import type { Archive, Catalog, Entry, Summary } from "../core/domain.ts";
import type { Request } from "../worker/archive.worker.ts";
import { AppFailure, type FailureCategory } from "../core/failure.ts";

declare const ARCHIVE_WORKER_PATH: string;
const WORKER_STARTUP_TIMEOUT_MS = 5_000;
const REQUEST_TIMEOUT_MS = 45_000;

function connect(worker: Worker, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(fail, WORKER_STARTUP_TIMEOUT_MS);

    function finish() {
      clearTimeout(timeout);
      signal.removeEventListener("abort", fail);
      worker.onmessage = null;
      worker.onerror = null;
    }

    function fail() {
      finish();
      reject(new AppFailure("worker"));
    }

    worker.onerror = fail;

    worker.onmessage = () => {
      finish();
      resolve();
    };

    signal.addEventListener("abort", fail, { once: true });
  });
}

export function archiveClient(): Archive {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const base = new URL(".", document.baseURI).href;
  let worker: Worker | undefined;
  let fallback: Archive | undefined;

  function request<T extends object>(message: Request) {
    return new Promise<T>((resolve, reject) => {
      signal.throwIfAborted();
      const { port1, port2 } = new MessageChannel();
      const timeout = setTimeout(fail, REQUEST_TIMEOUT_MS);

      function finish() {
        clearTimeout(timeout);
        signal.removeEventListener("abort", fail);
        port1.close();
      }

      function fail() {
        finish();
        reject(new AppFailure("worker"));
      }

      signal.addEventListener("abort", fail, { once: true });
      port1.onmessageerror = fail;

      port1.onmessage = ({
        data,
      }: MessageEvent<T | { failure: FailureCategory }>) => {
        finish();

        if ("failure" in data) {
          reject(new AppFailure(data.failure));
          return;
        }

        resolve(data);
      };

      worker!.postMessage(message, [port2]);
    });
  }

  return {
    async load() {
      try {
        worker = new Worker(new URL(ARCHIVE_WORKER_PATH, import.meta.url), {
          type: "module",
        });
        await connect(worker, signal);
      } catch {
        worker?.terminate();
        signal.throwIfAborted();
        const { createArchive } = await import("../core/archive.ts");
        signal.throwIfAborted();
        fallback = createArchive(base, { cooperative: true });
        return fallback.load();
      }

      worker.onerror = () => lifetime.abort();
      return request<Catalog>({ type: "load", base });
    },
    query(criteria) {
      return fallback
        ? fallback.query(criteria)
        : request<Summary>({ type: "query", criteria });
    },
    details(index) {
      return fallback
        ? fallback.details(index)
        : request<Entry[]>({ type: "details", index });
    },
    dispose() {
      lifetime.abort();
      fallback?.dispose();
      worker?.terminate();
    },
  };
}
