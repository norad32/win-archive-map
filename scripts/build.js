import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { publicFiles, readData, validate } from "./validate-data.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcDir = path.join(__dirname, "../src");
const distDir = path.join(__dirname, "../dist");

const dev = process.argv.includes("--dev");
const files = readData(path.join(srcDir, "data"));
console.log(validate(files));

const checksums = {
  "leaflet.js":
    "f7b4eaa14ccaebf9f043e408f033a7e682140be9ef153202e4d9271104c1088e",
  "leaflet.markercluster.js":
    "c8eda44eeaca55957db7b07bb281b90fe987b4baee00951bd2f6ea4af0154e87",
};

for (const [name, checksum] of Object.entries(checksums)) {
  const bytes = fs.readFileSync(path.join(srcDir, "vendor", name));
  assert.equal(
    createHash("sha256").update(bytes).digest("hex"),
    checksum,
    `Unexpected vendor change in ${name}`,
  );
}

if (fs.existsSync(distDir)) {
  fs.rmSync(distDir, { recursive: true });
}

fs.mkdirSync(distDir, { recursive: true });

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
  "vendor/leaflet.LICENSE.txt",
  "vendor/markercluster.LICENSE.txt",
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

async function bundle(entry, define = {}) {
  const css = entry.endsWith(".css");
  const result = await esbuild.build({
    entryPoints: [path.join(srcDir, entry)],
    outdir: css ? distDir : path.join(distDir, "js"),
    entryNames: dev ? "[name]" : "[name]-[hash]",
    bundle: true,
    minify: !dev,
    format: "esm",
    target: "es2022",
    metafile: true,
    define,
  });
  const [output] = Object.keys(result.metafile.outputs);
  return path.relative(distDir, path.resolve(output)).split(path.sep).join("/");
}

const [style, worker] = await Promise.all([
  bundle("style.css"),
  bundle("worker/archive.worker.ts"),
]);
const main = await bundle("app/main.ts", {
  ARCHIVE_WORKER_PATH: JSON.stringify(`./${path.basename(worker)}`),
});
const html = fs
  .readFileSync(path.join(srcDir, "index.html"), "utf8")
  .replace('href="style.css"', `href="${style}"`)
  .replace('src="js/main.js"', `src="${main}"`);
fs.writeFileSync(path.join(distDir, "index.html"), html);

if (!dev) {
  const size = [main, worker].reduce(
    (sum, file) =>
      sum + gzipSync(fs.readFileSync(path.join(distDir, file))).length,
    0,
  );
  console.log(`App and worker: ${size} gzip bytes`);
  assert.ok(size <= 10703 + 30 * 1024, "JavaScript exceeds the release budget");
}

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
  style,
  main,
  worker,
];
const built = fs
  .readdirSync(distDir, { recursive: true })
  .filter((file) => fs.statSync(path.join(distDir, file)).isFile())
  .map((file) => file.split(path.sep).join("/"));
assert.deepEqual(built.sort(), expected.sort());
