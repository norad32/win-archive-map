import { extractYearRange } from "./parse.ts";
import type { Criteria, Entry } from "./domain.ts";

const normalize = (value?: string | null) =>
  (value ?? "").trim().toLocaleLowerCase();

function ranges(value: string) {
  return [...value.matchAll(/(\d+)(?:\s*[a-zäöü]?\s*[-–]\s*(\d+))?/giu)].map(
    ([, first, last]) => {
      const a = Number(first);
      const b = Number(last ?? first);
      return { start: Math.min(a, b), end: Math.max(a, b) };
    },
  );
}

function memoize<T>(convert: (text: string) => T) {
  const cache = new Map<string, T>();

  return (key: string) => {
    if (!cache.has(key)) {
      cache.set(key, convert(key));
    }

    return cache.get(key)!;
  };
}

export function createRecordIndexer() {
  const years = memoize(extractYearRange);
  const numbers = memoize(ranges);
  const streets = memoize((value) => value.split("/").map(normalize));
  const normalizeArea = memoize(normalize);

  return (row: Entry, id: number) => ({
    row,
    id,
    title: normalize(row.title),
    district: normalizeArea(row.district ?? ""),
    neighbourhood: normalizeArea(row.neighbourhood ?? ""),
    streets: streets(row.street ?? ""),
    years: years(row.year ?? ""),
    numbers: numbers(String(row.housenumber || "")),
  });
}

export type Indexed = ReturnType<ReturnType<typeof createRecordIndexer>>;

export function createFilterPredicate(criteria: Criteria) {
  const words = normalize(criteria.title).split(/\s+/).filter(Boolean);
  const district = normalize(criteria.district);
  const neighbourhood = normalize(criteria.neighbourhood);
  const street = normalize(criteria.street);
  const numeric = /^\d+$/u.test(street);
  const start = Number.isFinite(criteria.yearFrom)
    ? criteria.yearFrom
    : undefined;
  const end = Number.isFinite(criteria.yearTo) ? criteria.yearTo : undefined;
  const lower = start ?? end;
  const upper = end ?? start;
  const from = criteria.houseNumberFrom?.trim();
  const to = criteria.houseNumberTo?.trim();
  const lo = Number.parseInt(from || to || "", 10);
  const hi = Number.parseInt(to || from || "", 10);

  return (row: Indexed) => {
    if (
      (district && district !== row.district) ||
      (neighbourhood && neighbourhood !== row.neighbourhood)
    ) {
      return false;
    }

    if (
      lower !== undefined &&
      upper !== undefined &&
      (!row.years || row.years.start > upper || row.years.end < lower)
    ) {
      return false;
    }

    if (
      street &&
      !row.streets.some(
        (s) =>
          s === street ||
          (numeric && /^\d+\p{L}$/u.test(s) && s.slice(0, -1) === street),
      )
    ) {
      return false;
    }

    if (
      (from || to) &&
      !row.numbers.some(
        (n) =>
          n.start <= hi &&
          n.end >= lo &&
          (lo !== hi || n.start % 2 !== n.end % 2 || n.start % 2 === lo % 2),
      )
    ) {
      return false;
    }

    return words.every((word) => row.title.includes(word));
  };
}
