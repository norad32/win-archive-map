import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createDataStore } from "../src/js/data/data-store.js";
import { createFilterPredicate } from "../src/js/ui/filter.js";
import {
  findGlossaryMatches,
  loadGlossary,
} from "../src/js/ui/glossary-matcher.js";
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

const store = createDataStore();
await store.load();
const groups = store.getGroups();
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
  const row = store.getEntries()[seed % store.getTotalCount()];
  queries.push({
    street: row.street ?? "",
    district: row.district ?? "",
    yearFrom: 1850 + (seed % 100),
    yearTo: 2000,
  });
}

const results = queries.map((criteria) => {
  const matches = createFilterPredicate(criteria);
  const visible = groups
    .map((g) => [g.key, g.repCoord, g.entries.filter(matches).map(identity)])
    .filter((g) => g[2].length);
  const unplaced = store.getUnlocatedEntries().filter(matches).map(identity);
  const keys = new Set(
    [...visible.flatMap((g) => g[2]), ...unplaced].map((pair) =>
      JSON.stringify(pair),
    ),
  );
  return {
    criteria,
    shown: keys.size,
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
