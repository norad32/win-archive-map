import { Config } from "./config.ts";
import { coordinate, entry, features, object } from "./validation.ts";
import { groupFeatures } from "./grouping.ts";
import { buildSearch } from "./search.ts";
import type { Archive, Criteria, Summary, Entry } from "./domain.ts";
import { AppFailure, categorize } from "./failure.ts";
import { requestJson } from "./request.ts";

function read(path: string, base: string, signal: AbortSignal) {
  return requestJson(base ? new URL(path, base).href : path, signal);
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
      throw new AppFailure("validation");
    }

    const { id } = feature.properties;
    const pair = feature.geometry.coordinates;

    if (pair === null) {
      continue;
    }

    if (typeof id !== "string" || !coordinate(pair)) {
      throw new AppFailure("validation");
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
    throw new AppFailure("validation");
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

  const failed = layers.find((layer) => layer.status === "rejected");
  return {
    entries,
    groups,
    unplaced,
    lastUpdated,
    partial: !!failed,
    layerFailure: failed ? categorize(failed.reason, "validation") : undefined,
  };
}

export function createArchive(
  base: string,
  { cooperative = false } = {},
): Archive {
  const lifetime = new AbortController();
  let engine: {
    query: (criteria: Criteria) => Summary;
    details: (index: number) => Entry[];
  };

  return {
    async load() {
      const { groups, unplaced, entries, lastUpdated, partial, layerFailure } =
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
        points: groups.map(({ key, coordinates }) => ({ key, coordinates })),
        total: entries.length,
        lastUpdated,
        partial,
        ...(layerFailure && { layerFailure }),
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
