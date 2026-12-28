import {
  createRecordIndexer,
  createFilterPredicate,
  type Indexed,
} from "./filter.ts";
import type { Criteria, Entry, Group, Summary } from "./domain.ts";

function countDecades(
  bins: Map<number, number>,
  item: Indexed,
  criteria: Criteria,
) {
  if (!item.years) {
    return;
  }

  const from = Math.max(item.years.start, criteria.yearFrom ?? -Infinity);
  const to = Math.min(item.years.end, criteria.yearTo ?? Infinity);

  for (let decade = Math.floor(from / 10) * 10; decade <= to; decade += 10) {
    bins.set(decade, (bins.get(decade) ?? 0) + 1);
  }
}

export function isUnfiltered(criteria: Criteria) {
  return !Object.values(criteria).some((value) =>
    typeof value === "number" ? Number.isFinite(value) : !!value,
  );
}

export function* buildSearch(groups: Group[], unplaced: Entry[]) {
  const indexRecord = createRecordIndexer();
  const identities = new Map<string, number>();
  const prepared = new Map<Entry, Indexed>();
  const allDecades = new Map<number, number>();

  function index(row: Entry, mapped: boolean) {
    let item = prepared.get(row);

    if (!item) {
      const key = JSON.stringify([row.id, row.signature]);
      const id = identities.get(key) ?? identities.size;
      item = indexRecord(row, id);

      if (id === identities.size) {
        identities.set(key, id);

        if (mapped) {
          countDecades(allDecades, item, {});
        }
      }

      prepared.set(row, item);
    }

    return item;
  }

  const placed: Indexed[][] = [];
  const unplacedRecords: Indexed[] = [];

  for (const [i, group] of groups.entries()) {
    placed.push(group.entries.map((row) => index(row, true)));

    if (i % 500 === 0) {
      yield;
    }
  }

  const mappedTotal = identities.size;

  for (const [i, row] of unplaced.entries()) {
    unplacedRecords.push(index(row, false));

    if (i % 2000 === 0) {
      yield;
    }
  }

  const total = identities.size;
  identities.clear();
  prepared.clear();
  let matches: ReturnType<typeof createFilterPredicate> | undefined;

  function query(criteria: Criteria): Summary {
    if (isUnfiltered(criteria)) {
      matches = undefined;
      return {
        counts: Uint32Array.from(placed, (rows) => rows.length),
        decades: allDecades,
        matchingRecordCount: total,
        mappedRecordCount: mappedTotal,
      };
    }

    const test = createFilterPredicate(criteria);
    matches = test;
    const seen = new Uint8Array(total);
    const counts = new Uint32Array(placed.length);
    const decades = new Map<number, number>();
    let matchingRecordCount = 0;

    function include(item: Indexed) {
      if (!test(item)) {
        return false;
      }

      if (!seen[item.id]) {
        seen[item.id] = 1;

        if (item.id < mappedTotal) {
          countDecades(decades, item, criteria);
        }

        matchingRecordCount++;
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

    const mappedRecordCount = matchingRecordCount;
    unplacedRecords.forEach(include);
    return { counts, matchingRecordCount, mappedRecordCount, decades };
  }

  function details(index: number) {
    const rows = placed[index] ?? [];
    return (matches ? rows.filter(matches) : rows).map((item) => item.row);
  }

  function unlocated() {
    return (matches ? unplacedRecords.filter(matches) : unplacedRecords).map(
      (item) => item.row,
    );
  }

  return { query, details, unlocated, mappedTotal };
}
