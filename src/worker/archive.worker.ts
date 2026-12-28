import { createArchive } from "../core/archive.ts";
import type { Archive, Criteria } from "../core/search.ts";

export type Request =
  | { type: "load"; base: string }
  | { type: "query"; criteria: Criteria }
  | { type: "details"; index: number };

let archive: Archive;

async function handle({ data, ports: [reply] }: MessageEvent<Request>) {
  if (!reply) {
    return;
  }

  try {
    switch (data.type) {
      case "load": {
        if (new URL(data.base).origin !== self.location.origin) {
          throw new Error("Invalid origin");
        }

        archive = createArchive(data.base);
        reply.postMessage(await archive.load());
        break;
      }

      case "query": {
        const result = await archive.query(data.criteria);
        reply.postMessage(result, [result.counts.buffer as ArrayBuffer]);
        break;
      }

      case "details": {
        reply.postMessage(await archive.details(data.index));
        break;
      }
    }
  } catch {
    reply.postMessage(null);
  } finally {
    reply.close();
  }
}

self.onmessage = handle;
self.postMessage("ready");
