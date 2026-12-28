import { indexer, predicate, type Indexed } from "./filter.ts";

export type Area = {
  district?: string | null;
  neighbourhood?: string | null;
};

export type Part = Area & { loc: string[]; housenumbers: string[] };

export type Entry = Area & {
  id: string;
  signature: string;
  title?: string | null;
  year?: string | null;
  street?: string | null;
  housenumber?: string | number | null;
  loc: string | string[] | null;
  locationParts?: Part[] | null;
};

export type Criteria = {
  yearFrom?: number;
  yearTo?: number;
  street?: string;
  houseNumberFrom?: string;
  houseNumberTo?: string;
  district?: string;
  neighbourhood?: string;
  title?: string;
};

export type Point = { key: string; repCoord: [number, number] };
export type Group = Point & { entries: Entry[] };
export type Pin = Point & { index: number; count: number };
export type Summary = { counts: Uint32Array; shown: number };
export type Catalog = {
  points: Point[];
  total: number;
  lastUpdated: Date | null;
  partial: boolean;
};

export interface Archive {
  load(): Promise<Catalog>;
  query(criteria: Criteria): Promise<Summary>;
  details(index: number): Promise<Entry[]>;
  dispose(): void;
}

export function isUnfiltered(criteria: Criteria) {
  return !Object.values(criteria).some((value) =>
    typeof value === "number" ? Number.isFinite(value) : !!value,
  );
}

export function* buildSearch(groups: Group[], unplaced: Entry[]) {
  const prepare = indexer();
  const identities = new Map<string, number>();
  const prepared = new Map<Entry, Indexed>();

  function index(row: Entry) {
    let item = prepared.get(row);

    if (!item) {
      const key = JSON.stringify([row.id, row.signature]);
      const id = identities.get(key) ?? identities.size;
      identities.set(key, id);
      item = prepare(row, id);
      prepared.set(row, item);
    }

    return item;
  }

  const placed: Indexed[][] = [];
  const missing: Indexed[] = [];

  for (const [i, group] of groups.entries()) {
    placed.push(group.entries.map(index));

    if (i % 500 === 0) {
      yield;
    }
  }

  for (const [i, row] of unplaced.entries()) {
    missing.push(index(row));

    if (i % 2000 === 0) {
      yield;
    }
  }

  const total = identities.size;
  identities.clear();
  prepared.clear();
  let matches: ReturnType<typeof predicate> | undefined;

  function query(criteria: Criteria): Summary {
    if (isUnfiltered(criteria)) {
      matches = undefined;
      return {
        counts: Uint32Array.from(placed, (rows) => rows.length),
        shown: total,
      };
    }

    const test = predicate(criteria);
    matches = test;
    const seen = new Uint8Array(total);
    const counts = new Uint32Array(placed.length);
    let shown = 0;

    function include(item: Indexed) {
      if (!test(item)) {
        return false;
      }

      if (!seen[item.id]) {
        seen[item.id] = 1;
        shown++;
      }

      return true;
    }

    for (const [i, rows] of placed.entries()) {
      let count = 0;

      for (const item of rows) {
        if (include(item)) {
          count++;
        }
      }

      counts[i] = count;
    }

    missing.forEach(include);
    return { counts, shown };
  }

  function details(index: number) {
    const rows = placed[index] ?? [];
    return (matches ? rows.filter(matches) : rows).map((item) => item.row);
  }

  function unlocated() {
    return (matches ? missing.filter(matches) : missing).map(
      (item) => item.row,
    );
  }

  return { query, details, unlocated };
}

export function createSearch(groups: Group[], unplaced: Entry[]) {
  const builder = buildSearch(groups, unplaced);
  let step = builder.next();

  while (!step.done) {
    step = builder.next();
  }

  return step.value;
}
