import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import * as esbuild from "esbuild";
import assert from "node:assert/strict";
import { publicFiles, readData, validate } from "./validate-data.ts";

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
    "5dc281c102a340c368aeb80efabe7023a7777c7105ec31757552253c81198d5e",
  "leaflet.css":
    "c0ff3573011d44735cc6331df97c7cf6ce3b1171316cf57efa357d2b9d8201ee",
  "leaflet.LICENSE.txt":
    "bbc959aaef7488b38942e7f05cfd1244351f8bce54261951ea17dd7cf60f894b",
  "markercluster.LICENSE.txt":
    "c828b9b0397ae77a9f0b81ff0af4c2fec51165e86c8dbd613ee62744378b38a4",
  "images/marker-icon.png":
    "574c3a5cca85f4114085b6841596d62f00d7c892c7b03f28cbfa301deb1dc437",
  "images/marker-icon-2x.png":
    "00179c4c1ee830d3a108412ae0d294f55776cfeb085c60129a39aa6fc4ae2528",
  "images/marker-shadow.png":
    "264f5c640339f042dd729062cfc04c17f8ea0f29882b538e3848ed8f10edb4da",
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
  ...Object.keys(checksums).map((name) => `vendor/${name}`),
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
