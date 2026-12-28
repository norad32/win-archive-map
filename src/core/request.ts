import { AppFailure } from "./failure.ts";

const DATA_TIMEOUT_MS = 30_000;

export async function requestJson(
  url: string,
  signal?: AbortSignal,
  timeoutMs = DATA_TIMEOUT_MS,
) {
  const timeout = AbortSignal.timeout(timeoutMs);

  try {
    const response = await fetch(url, {
      mode: "same-origin",
      credentials: "omit",
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });

    if (!response.ok) {
      throw new AppFailure("network");
    }

    const modified = response.headers.get("Last-Modified");
    const data: unknown = await response.json();
    return { data, lastUpdated: modified ? new Date(modified) : null };
  } catch (error) {
    signal?.throwIfAborted();

    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }

    throw new AppFailure(
      error instanceof SyntaxError ? "validation" : "network",
    );
  }
}
