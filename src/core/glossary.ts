import { Config } from "./config.ts";
import { object, strings } from "./validation.ts";
import type { Entry } from "./search.ts";

type Terms = string | string[] | null | undefined;
type Article = {
  title: string;
  url?: string;
  category?: string;
  subtitle?: string;
  loc?: Terms;
  street?: Terms;
  district?: Terms;
  neighbourhood?: Terms;
  tags?: Terms;
};
export type PreparedArticle = Article & {
  _locs: string[];
  _districts: string[];
  _neighbourhoods: string[];
  _streets: string[];
  _tags: string[];
};

function article(value: unknown): value is Article {
  if (!object(value) || typeof value.title !== "string") {
    return false;
  }

  return (
    ["url", "category", "subtitle"].every(
      (key) => value[key] === undefined || typeof value[key] === "string",
    ) &&
    ["loc", "street", "district", "neighbourhood", "tags"].every(
      (key) =>
        value[key] == null ||
        typeof value[key] === "string" ||
        strings(value[key]),
    )
  );
}

const loads = new WeakMap<AbortSignal, Promise<PreparedArticle[]>>();
const defaultLifetime = new AbortController().signal;

export function loadGlossary(signal = defaultLifetime) {
  const cached = loads.get(signal);

  if (cached) {
    return cached;
  }

  const request = (async () => {
    const res = await fetch(Config.GLOSSARY_URL, {
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });

    if (!res.ok) {
      throw new Error(`Failed to load glossary: ${res.status}`);
    }

    const data: unknown = await res.json();

    if (!Array.isArray(data) || !data.every(article)) {
      throw new Error("Invalid glossary");
    }

    return data.map((entry) => ({
      ...entry,
      _locs: toArray(entry.loc)
        .map((loc) => String(loc).trim())
        .filter(Boolean),
      _districts: splitCommaSeparatedString(entry.district).map(normalize),
      _neighbourhoods: splitCommaSeparatedString(entry.neighbourhood).map(
        normalize,
      ),
      _streets: splitCommaSeparatedString(entry.street).map(normalize),
      _tags: splitCommaSeparatedString(entry.tags).map(normalize),
    }));
  })().catch((err) => {
    loads.delete(signal);
    throw err;
  });

  loads.set(signal, request);
  return request;
}

export function normalize(text: string | null | undefined) {
  if (!text) {
    return "";
  }

  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\s/-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toArray(value: Terms) {
  if (Array.isArray(value)) {
    return value;
  }

  if (value == null || value === "") {
    return [];
  }

  return [value];
}

function splitCommaSeparatedString(value: Terms) {
  return toArray(value)
    .flatMap((item) => (typeof item === "string" ? item.split(",") : []))
    .map((item) => item.trim())
    .filter(Boolean);
}

function compareAlphabetically(a: Article, b: Article) {
  const titleA = (a.title || "").toLowerCase();
  const titleB = (b.title || "").toLowerCase();
  return titleA.localeCompare(titleB, "de");
}

type MatchFields = Partial<
  Pick<Entry, "title" | "district" | "neighbourhood" | "loc">
> & { street?: Terms };

export function findGlossaryMatches(
  props: MatchFields,
  glossary: PreparedArticle[],
) {
  return matchGroup([props], glossary);
}

export function matchGroup(
  entries: MatchFields[],
  glossary: PreparedArticle[],
) {
  if (!glossary || glossary.length === 0) {
    return [];
  }

  const locations = new Set<string>();
  const districts = new Set<string>();
  const areas = new Set<string>();
  const streets = new Set<string>();
  const titles = new Set<string>();

  for (const row of entries) {
    for (const id of toArray(row.loc)) {
      locations.add(String(id).trim());
    }

    for (const street of toArray(row.street)) {
      streets.add(normalize(street));
    }

    districts.add(normalize(row.district));
    areas.add(normalize(row.neighbourhood));
    titles.add(normalize(row.title));
  }

  const text = [...titles].join("\0");

  const results = glossary.filter(
    (entry) =>
      entry._locs.some((id) => id && locations.has(id)) ||
      entry._streets.some((street) => street && streets.has(street)) ||
      entry._districts.some(
        (district) => district && districts.has(district),
      ) ||
      entry._neighbourhoods.some((area) => area && areas.has(area)) ||
      entry._tags.some((tag) => tag && text.includes(tag)),
  );

  return results.sort(compareAlphabetically);
}
