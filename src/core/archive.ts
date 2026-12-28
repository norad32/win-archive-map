import { Config } from "../js/config.js";
import { groupFeatures } from "./grouping.js";
import {
  buildSearch,
  type createSearch,
  type Entry,
  type Group,
  type Archive,
} from "./search.ts";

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

  if (
    !data ||
    typeof data !== "object" ||
    !("features" in data) ||
    !Array.isArray(data.features)
  ) {
    throw new Error("Invalid points");
  }

  const result = new Map<string, [number, number]>();

  for (const feature of data.features) {
    const id = feature?.properties?.id;
    const pair = feature?.geometry?.coordinates;

    if (pair === null) {
      continue;
    }

    if (
      typeof id !== "string" ||
      !Array.isArray(pair) ||
      pair.length < 2 ||
      !pair.every(Number.isFinite) ||
      Math.abs(pair[0]) > 180 ||
      Math.abs(pair[1]) > 90
    ) {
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

  if (
    !Array.isArray(data) ||
    !data.every((row) => typeof row?.id === "string")
  ) {
    throw new Error("Invalid archive");
  }

  const entries: Entry[] = data;
  const coordinates = new Map<string, [number, number]>();

  for (const layer of layers) {
    if (layer.status === "fulfilled") {
      for (const [id, pair] of layer.value) {
        coordinates.set(id, pair);
      }
    }
  }

  const groups = groupFeatures(entries, coordinates) as Group[];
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
    async query(criteria) {
      return engine.query(criteria);
    },
    async details(index) {
      return engine.details(index);
    },
    dispose() {
      lifetime.abort();
    },
  };
}
