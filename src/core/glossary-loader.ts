import { Config } from "./config.ts";
import { requestJson } from "./request.ts";
import { AppFailure } from "./failure.ts";
import { article } from "./validation.ts";
import { prepareArticle, type PreparedArticle } from "./glossary.ts";

const GLOSSARY_TIMEOUT_MS = 15_000;
const loads = new WeakMap<AbortSignal, Promise<PreparedArticle[]>>();
const defaultLifetime = new AbortController().signal;

export function loadGlossary(signal = defaultLifetime) {
  const cached = loads.get(signal);

  if (cached) {
    return cached;
  }

  const request = (async () => {
    const { data } = await requestJson(
      Config.GLOSSARY_URL,
      signal,
      GLOSSARY_TIMEOUT_MS,
    );

    if (!Array.isArray(data) || !data.every(article)) {
      throw new AppFailure("validation");
    }

    return data.map(prepareArticle);
  })().catch((err) => {
    loads.delete(signal);
    throw err;
  });

  loads.set(signal, request);
  return request;
}
