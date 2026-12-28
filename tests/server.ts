import { createServer, type ServerResponse } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { readFileSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { gzipSync } from "node:zlib";

const prefix = "/win-archive-map/";
const types: Record<string, string> = {
  ".js": "text/javascript",
  ".json": "application/json",
  ".geojson": "application/geo+json",
  ".css": "text/css",
  ".html": "text/html",
  ".xml": "application/xml",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

type Network = {
  latencyMs: number;
  bytesPerSecond: number;
  transferred: (path: string, size: number, elapsed: number) => void;
};

function throttledSender(network: Network) {
  let available = 0;
  const packetSize = 16 * 1024;

  return async (path: string, res: ServerResponse, bytes: Buffer) => {
    const start = performance.now();
    await delay(network.latencyMs);

    for (let offset = 0; offset < bytes.length; offset += packetSize) {
      if (res.destroyed) {
        return;
      }

      const packet = bytes.subarray(offset, offset + packetSize);
      const now = performance.now();
      available =
        Math.max(now, available) +
        (packet.length * 1000) / network.bytesPerSecond;
      await delay(Math.ceil(available - now));
      res.write(packet);
    }

    res.end();
    network.transferred(path, bytes.length, performance.now() - start);
  };
}

export function serve(port = 0, network?: Network) {
  const root = resolve(process.env.MAP_DIST || "dist");
  const cache = new Map<string, Buffer>();
  const send = network && throttledSender(network);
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

      if (send) {
        void send(path, res, bytes).catch(() => res.destroy());
      } else {
        res.end(bytes);
      }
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
