import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { gzipSync } from "node:zlib";

export const prefix = "/win-archive-map/";
const types: Record<string, string> = {
  ".js": "text/javascript",
  ".json": "application/json",
  ".geojson": "application/geo+json",
  ".css": "text/css",
  ".html": "text/html",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

export function serve(port = 0) {
  const root = resolve(process.env.MAP_DIST || "dist");
  const cache = new Map<string, Buffer>();
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    const file = resolve(root, path.slice(prefix.length) || "index.html");

    if (
      !path.startsWith(prefix) ||
      !file.startsWith(root + sep) ||
      !types[extname(file)]
    ) {
      return res.writeHead(404).end();
    }

    try {
      const bytes = cache.get(file) ?? gzipSync(readFileSync(file));
      cache.set(file, bytes);

      res.writeHead(200, {
        "Content-Type": types[extname(file)],
        "Content-Encoding": "gzip",
        "Content-Length": bytes.length,
        "Cache-Control": "max-age=600",
        "Last-Modified": "Mon, 01 Jun 2026 10:00:00 GMT",
      });
      res.end(bytes);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise<{ url: string; close: () => void }>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const address = server.address();

      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Missing test server address"));
        return;
      }

      resolve({
        url: `http://127.0.0.1:${address.port}${prefix}`,
        close: () => server.close(),
      });
    });
  });
}

if (import.meta.main) {
  await serve(8129);
}
