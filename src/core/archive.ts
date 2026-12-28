import { Config } from "./config.ts";
import { coordinate, entry, features, object } from "./validation.ts";
import { groupFeatures } from "./grouping.ts";
import { buildSearch, type createSearch, type Archive } from "./search.ts";

async function read(path: string, base: string, signal: AbortSignal) {
  const url = base ? new URL(path, base).href : path;
  const response = await fetch(url, {
    mode: "same-origin",
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  });

  if (!response.ok) {
    throw new Error("Data unavailable");
  }

  const modified = response.headers.get("Last-Modified");
  return {
    data: (await response.json()) as unknown,
    lastUpdated: modified ? new Date(modified) : null,
  };
}

async function points(path: string, base: string, signal: AbortSignal) {
  const { data } = await read(path, base, signal);

  const result = new Map<string, [number, number]>();

  for (const feature of features(data)) {
    if (
      !object(feature) ||
      !object(feature.properties) ||
      !object(feature.geometry) ||
      feature.geometry.type !== "Point"
    ) {
      throw new Error("Invalid point");
    }

    const { id } = feature.properties;
    const pair = feature.geometry.coordinates;

    if (pair === null) {
      continue;
    }

    if (typeof id !== "string" || !coordinate(pair)) {
      throw new Error("Invalid coordinates");
    }

    result.set(id, [pair[0], pair[1]]);
  }

  return result;
}

export async function loadRecords(
  base = "",
  signal = new AbortController().signal,
) {
  const [archive, ...layers] = await Promise.allSettled([
    read(Config.ARCHIVE_URL, base, signal),
    points(Config.ADDRESSES_URL, base, signal),
    points(Config.LOCATIONS_URL, base, signal),
  ] as const);
  signal.throwIfAborted();

  if (archive.status === "rejected") {
    throw archive.reason;
  }

  const { data, lastUpdated } = archive.value;

  if (!Array.isArray(data) || !data.every(entry)) {
    throw new Error("Invalid archive");
  }

  const entries = data;
  const coordinates = new Map<string, [number, number]>();

  for (const layer of layers) {
    if (layer.status === "fulfilled") {
      for (const [id, pair] of layer.value) {
        coordinates.set(id, pair);
      }
    }
  }

  const groups = groupFeatures(entries, coordinates);
  const unplaced = entries.filter((row) => {
    if (row.locationParts?.length) {
      return !row.locationParts.some((part) =>
        part.loc.some((id) => coordinates.has(id)),
      );
    }

    return Array.isArray(row.loc)
      ? !row.loc.some((id) => coordinates.has(id))
      : !row.loc || !coordinates.has(row.loc);
  });

  return {
    entries,
    groups,
    unplaced,
    lastUpdated,
    partial: layers.some((layer) => layer.status === "rejected"),
  };
}

export function createArchive(base: string, cooperative = false): Archive {
  const lifetime = new AbortController();
  let engine: ReturnType<typeof createSearch>;

  return {
    async load() {
      const { groups, unplaced, entries, lastUpdated, partial } =
        await loadRecords(base, lifetime.signal);
      const builder = buildSearch(groups, unplaced);
      let step = builder.next();

      while (!step.done) {
        if (cooperative) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          lifetime.signal.throwIfAborted();
        }

        step = builder.next();
      }

      engine = step.value;
      return {
        points: groups.map(({ key, repCoord }) => ({ key, repCoord })),
        total: entries.length,
        lastUpdated,
        partial,
      };
    },
    query(criteria) {
      return Promise.resolve(engine.query(criteria));
    },
    details(index) {
      return Promise.resolve(engine.details(index));
    },
    dispose() {
      lifetime.abort();
    },
  };
}
