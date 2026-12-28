import { test } from "node:test";
import assert from "node:assert/strict";
import { createSearch } from "./search.ts";

const row = { id: "1", signature: "A", loc: ["a", "b"], year: "1918-1921" };
const search = createSearch(
  ["a", "b"].map((key) => ({ key, coordinates: [8.7, 47.5], entries: [row] })),
  [
    { id: "2", signature: "B", loc: null, year: "1923" },
    { id: "3", signature: "C", loc: null, year: null },
  ],
);

test("query_Should_CountEachRecordOncePerDecade_If_LocationsOverlap", () => {
  assert.deepEqual(
    search.query({}).decades,
    new Map([
      [1910, 1],
      [1920, 1],
    ]),
  );
});

test("query_Should_OmitUnmappedRecordsFromDecades_If_Filtered", () => {
  assert.equal(search.query({ yearFrom: 1923 }).decades.size, 0);
});

test("buildSearch_Should_CountOneMappedRecord_If_LocationsOverlap", () => {
  assert.equal(search.mappedTotal, 1);
});

test("query_Should_ClipDecades_If_YearsFiltered", () => {
  assert.deepEqual(
    search.query({ yearFrom: 1920, yearTo: 1921 }).decades,
    new Map([[1920, 1]]),
  );
});
