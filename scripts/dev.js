import { context } from "esbuild";
import { spawn, execFileSync } from "node:child_process";
import { copyFileSync, watch } from "node:fs";

execFileSync(process.execPath, ["scripts/build.js", "--dev"], {
  stdio: "inherit",
});
const html = watch("src", (_, name) => {
  if (name === "index.html") {
    copyFileSync("src/index.html", "dist/index.html");
  }
});
const app = await context({
  define: { ARCHIVE_WORKER_PATH: JSON.stringify("./archive.worker.js") },
  entryPoints: {
    "js/main": "src/app/main.ts",
    "js/archive.worker": "src/worker/archive.worker.ts",
    style: "src/style.css",
  },
  outdir: "dist",
  bundle: true,
  target: "es2022",
  format: "esm",
});
await app.watch();
const server = spawn(
  "http-server",
  ["dist", "-a", "127.0.0.1", "-p", "8000", "-c-1"],
  { stdio: "inherit" },
);
server.once("exit", async () => {
  html.close();
  await app.dispose();
});
