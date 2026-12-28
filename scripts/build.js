import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { spawnSync } from "child_process";
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { publicFiles, readData, validate } from "./validate-data.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(__dirname, "../src");
const distDir = path.join(__dirname, "../dist");

function runTests() {
  const result = spawnSync(
    "node",
    [
      "--test",
      "--experimental-test-coverage",
      path.join(__dirname, "../tests/*.test.js"),
    ],
    {
      stdio: "inherit",
    },
  );

  if (result.status !== 0) {
    console.error("Tests failed. Aborting build.");
    process.exit(result.status ?? 1);
  }
}

runTests();
const files = readData(path.join(srcDir, "data"));
console.log(validate(files));

if (fs.existsSync(distDir)) {
  fs.rmSync(distDir, { recursive: true });
}

fs.mkdirSync(distDir, { recursive: true });

fs.copyFileSync(
  path.join(srcDir, "index.html"),
  path.join(distDir, "index.html"),
);
fs.copyFileSync(
  path.join(srcDir, "robots.txt"),
  path.join(distDir, "robots.txt"),
);
fs.copyFileSync(
  path.join(srcDir, "sitemap.xml"),
  path.join(distDir, "sitemap.xml"),
);
const resources = [
  "assets/favicon.png",
  "assets/favicon.svg",
  "assets/apple-touch-icon.png",
  "assets/og-image.png",
  "vendor/leaflet.js",
  "vendor/leaflet.css",
  "vendor/leaflet.markercluster.js",
  "vendor/MarkerCluster.css",
  "vendor/MarkerCluster.Default.css",
  "vendor/images/marker-icon.png",
  "vendor/images/marker-icon-2x.png",
  "vendor/images/marker-shadow.png",
];

for (const file of resources) {
  const out = path.join(distDir, file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.copyFileSync(path.join(srcDir, file), out);
}

await esbuild.build({
  entryPoints: [path.join(srcDir, "style.css")],
  outfile: path.join(distDir, "style.css"),
  minify: true,
  loader: { ".css": "css" },
});

await esbuild.build({
  entryPoints: [
    path.join(srcDir, "app/main.ts"),
    path.join(srcDir, "worker/archive.worker.ts"),
  ],
  outdir: path.join(distDir, "js"),
  entryNames: "[name]",
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
});

const outData = path.join(distDir, "data");
fs.mkdirSync(outData);

for (const name of publicFiles) {
  fs.writeFileSync(path.join(outData, name), JSON.stringify(files[name]));
}

assert.deepEqual(readData(outData), files);
const expected = [
  ...resources,
  ...publicFiles.map((name) => `data/${name}`),
  "index.html",
  "sitemap.xml",
  "robots.txt",
  "style.css",
  "js/main.js",
  "js/archive.worker.js",
];
const built = fs
  .readdirSync(distDir, { recursive: true })
  .filter((file) => fs.statSync(path.join(distDir, file)).isFile());
assert.deepEqual(built.sort(), expected.sort());
