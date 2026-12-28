import { loadGlossary } from "../src/core/glossary-loader.ts";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { loadRecords } from "../src/core/archive.ts";
import { createSearch } from "./search.ts";
import type { Criteria, Entry } from "../src/core/domain.ts";
import { loadBoundaryData } from "../src/core/boundary.ts";
import { loadStreets } from "../src/core/streets.ts";
import { matchGroup } from "../src/core/glossary.ts";
import {
  buildSignatureLink,
  buildCustomLink,
} from "../src/core/link-builder.ts";

const fingerprint = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const sources: Record<string, string> = {};

globalThis.fetch = (path) => {
  assert.ok(typeof path === "string");
  const bytes = readFileSync(`src/${path}`);
  sources[path] = createHash("sha256").update(bytes).digest("hex");
  return Promise.resolve(new Response(bytes));
};

const { entries, groups, unplaced: missing } = await loadRecords();
await Promise.all([loadStreets(), loadBoundaryData()]);
const engine = createSearch(groups, missing);
const glossary = await loadGlossary();
const identity = ({ id, signature }: Entry) => [id, signature];
const queries: Criteria[] = [
  {},
  { title: "Mörsburg" },
  { yearFrom: 1900, yearTo: 1900 },
  { street: "Technikumstrasse", houseNumberFrom: "81", houseNumberTo: "84" },
  { district: "Winterthur-Stadt", neighbourhood: "Altstadt" },
  { title: "bahnhof winterthur", yearFrom: 1920, yearTo: 1970 },
];
let seed = 1900;

for (let i = 0; i < 12; i++) {
  seed = (seed * 16807) % 2147483647;
  const row = entries[seed % entries.length];
  assert.ok(row);
  queries.push({
    street: row.street ?? "",
    district: row.district ?? "",
    yearFrom: 1850 + (seed % 100),
    yearTo: 2000,
  });
}

const results = queries.map((criteria) => {
  const { counts, matchingRecordCount: shown } = engine.query(criteria);
  const visible = groups
    .map(
      (g, i) =>
        [g.key, g.coordinates, engine.details(i).map(identity)] as const,
    )
    .filter((g) => g[2].length);
  assert.deepEqual(
    Array.from(counts).filter(Boolean),
    visible.map((g) => g[2].length),
  );
  const unplaced = engine.unlocated().map(identity);
  return {
    criteria,
    shown,
    groups: visible.length,
    ordered: fingerprint(visible),
    unplaced: fingerprint(unplaced),
  };
});
const largest = groups.reduce((a, b) =>
  a.entries.length > b.entries.length ? a : b,
);
const links = largest.entries.map((row) => [
  buildSignatureLink(row),
  buildCustomLink(row),
]);
const articles = [
  ...new Set(
    matchGroup(largest.entries, glossary).map((article) => article.url),
  ),
].sort();
const snapshot = {
  sources,
  results,
  details: fingerprint(largest.entries),
  links: fingerprint(links),
  articles: fingerprint(articles),
};
const path = new URL("fixtures/archive-baseline.json", import.meta.url);

if (process.argv.includes("--record")) {
  writeFileSync(path, JSON.stringify(snapshot, null, 2) + "\n");
}

const expected: unknown = JSON.parse(readFileSync(path, "utf8"));
assert.deepEqual(snapshot, expected);
console.log(
  `Verified ${results.length} archive queries and ${largest.entries.length} detail rows`,
);
