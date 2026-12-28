import { extractYearRange } from "./parse.ts";
import type { Criteria, Entry } from "./domain.ts";

const normalize = (value?: string | null) =>
  (value ?? "").trim().toLocaleLowerCase();

function ranges(value: string) {
  const result = [];

  for (const raw of value.split(",")) {
    const part = raw.replace(/\(\?\)|[\^¨]/gu, "").trim();
    const open = part.match(/^(?:-\s*(\d+)|(\d+)\s*-)$/u);

    if (open) {
      const number = Number(open[1] ?? open[2]);
      result.push({ start: number, end: number });
      continue;
    }

    // Whitespace separates address tokens in the maintenance files.
    for (const chunk of part.split(/[\s/+.]+|und/iu)) {
      const match = chunk.match(
        /^(\d+)(?:[a-zäöü]?[-–](\d+)[a-zäöü]?|[a-zäöü]*|[a-zäöü]?[-–][a-zäöü])$/iu,
      );

      if (match) {
        const a = Number(match[1]);
        const b = Number(match[2] ?? match[1]);
        result.push({ start: Math.min(a, b), end: Math.max(a, b) });
      }
    }
  }

  return result;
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
  const houseNumberFrom = Number.parseInt(from || to || "", 10);
  const houseNumberTo = Number.parseInt(to || from || "", 10);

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
          n.start <= houseNumberTo &&
          n.end >= houseNumberFrom &&
          (houseNumberFrom !== houseNumberTo ||
            n.start % 2 !== n.end % 2 ||
            n.start % 2 === houseNumberFrom % 2),
      )
    ) {
      return false;
    }

    return words.every((word) => row.title.includes(word));
  };
}
