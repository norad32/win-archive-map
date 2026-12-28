import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { loadRecords } from "../src/core/archive.ts";
import { createSearch } from "../src/core/search.ts";
import { loadBoundaryData } from "../src/js/data/boundary.js";
import { loadStreets } from "../src/js/data/districts.js";
import { findGlossaryMatches, loadGlossary } from "../src/core/glossary.js";
import {
  buildSignatureLink,
  buildCustomLink,
} from "../src/js/utils/link-builder.js";

const fingerprint = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const sources = {};

globalThis.fetch = async (path) => {
  const bytes = readFileSync(`src/${path}`);
  sources[path] = createHash("sha256").update(bytes).digest("hex");
  return new Response(bytes);
};

const { entries, groups, unplaced: missing } = await loadRecords();
await Promise.all([loadStreets(), loadBoundaryData()]);
const engine = createSearch(groups, missing);
const glossary = await loadGlossary();
const identity = ({ id, signature }) => [id, signature];
const queries = [
  {},
  { title: "Mörsburg" },
  { yearFrom: 1900 },
  { street: "Technikumstrasse", houseNumberFrom: "81", houseNumberTo: "84" },
  { district: "Winterthur-Stadt", neighbourhood: "Altstadt" },
  { title: "bahnhof winterthur", yearFrom: 1920, yearTo: 1970 },
];
let seed = 1900;

for (let i = 0; i < 12; i++) {
  seed = (seed * 16807) % 2147483647;
  const row = entries[seed % entries.length];
  queries.push({
    street: row.street ?? "",
    district: row.district ?? "",
    yearFrom: 1850 + (seed % 100),
    yearTo: 2000,
  });
}

const results = queries.map((criteria) => {
  const { counts, shown } = engine.query(criteria);
  const visible = groups
    .map((g, i) => [g.key, g.repCoord, engine.details(i).map(identity)])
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
    largest.entries.flatMap((row) =>
      findGlossaryMatches(row, glossary).map((g) => g.url),
    ),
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

const expected = JSON.parse(readFileSync(path));
assert.deepEqual(snapshot, expected);
console.log(
  `Verified ${results.length} archive queries and ${largest.entries.length} detail rows`,
);
