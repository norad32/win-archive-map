import { context } from "esbuild";
import { spawn } from "node:child_process";
import { execFileSync } from "node:child_process";

execFileSync(process.execPath, ["scripts/build.js"], { stdio: "inherit" });
const app = await context({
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
  await app.dispose();
});
