import { createFilterPredicate } from "./filter.js";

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
  locationParts?: Part[];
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

export function createSearch(groups: Group[], unplaced: Entry[]) {
  let results: Entry[][] = [];

  function query(criteria: Criteria): Summary {
    const matches = createFilterPredicate(criteria);
    const shown = new Set<string>();
    const counts = new Uint32Array(groups.length);

    function include(entry: Entry) {
      if (!matches(entry)) {
        return false;
      }

      shown.add(JSON.stringify([entry.id, entry.signature]));
      return true;
    }

    results = groups.map((group, index) => {
      const entries = group.entries.filter(include);
      counts[index] = entries.length;
      return entries;
    });
    unplaced.forEach(include);
    return { counts, shown: shown.size };
  }

  return { query, details: (index: number) => results[index] ?? [] };
}
