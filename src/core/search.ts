import {
  createRecordIndexer,
  createFilterPredicate,
  type Indexed,
} from "./filter.ts";
import type { Criteria, Entry, Group, Summary } from "./domain.ts";

export function isUnfiltered(criteria: Criteria) {
  return !Object.values(criteria).some((value) =>
    typeof value === "number" ? Number.isFinite(value) : !!value,
  );
}

export function* buildSearch(groups: Group[], unplaced: Entry[]) {
  const indexRecord = createRecordIndexer();
  const identities = new Map<string, number>();
  const prepared = new Map<Entry, Indexed>();

  function index(row: Entry) {
    let item = prepared.get(row);

    if (!item) {
      const key = JSON.stringify([row.id, row.signature]);
      const id = identities.get(key) ?? identities.size;
      identities.set(key, id);
      item = indexRecord(row, id);
      prepared.set(row, item);
    }

    return item;
  }

  const placed: Indexed[][] = [];
  const unplacedRecords: Indexed[] = [];

  for (const [i, group] of groups.entries()) {
    placed.push(group.entries.map(index));

    if (i % 500 === 0) {
      yield;
    }
  }

  const mappedTotal = identities.size;

  for (const [i, row] of unplaced.entries()) {
    unplacedRecords.push(index(row));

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
        matchingRecordCount: total,
        mappedRecordCount: mappedTotal,
      };
    }

    const test = createFilterPredicate(criteria);
    matches = test;
    const seen = new Uint8Array(total);
    const counts = new Uint32Array(placed.length);
    let matchingRecordCount = 0;

    function include(item: Indexed) {
      if (!test(item)) {
        return false;
      }

      if (!seen[item.id]) {
        seen[item.id] = 1;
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
    return { counts, matchingRecordCount, mappedRecordCount };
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

  return { query, details, unlocated };
}
