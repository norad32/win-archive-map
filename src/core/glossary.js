import { Config } from "../js/config.js";

let glossaryData = null;
let glossaryLoadPromise = null;

export async function loadGlossary() {
  if (glossaryData) {
    return glossaryData;
  }

  if (glossaryLoadPromise) {
    return glossaryLoadPromise;
  }

  glossaryLoadPromise = (async () => {
    const res = await fetch(Config.GLOSSARY_URL, {
      redirect: "error",
      credentials: "omit",
      signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
      throw new Error(`Failed to load glossary: ${res.status}`);
    }

    const data = await res.json();

    glossaryData = data.map((entry) => ({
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

    return glossaryData;
  })().catch((err) => {
    glossaryLoadPromise = null;
    throw err;
  });

  return glossaryLoadPromise;
}

export function normalize(text) {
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

function toArray(value) {
  if (Array.isArray(value)) {
    return value;
  }

  if (value == null || value === "") {
    return [];
  }

  return [value];
}

function splitCommaSeparatedString(value) {
  return toArray(value)
    .flatMap((item) => (typeof item === "string" ? item.split(",") : []))
    .map((item) => item.trim())
    .filter(Boolean);
}

function compareAlphabetically(a, b) {
  const titleA = (a.title || "").toLowerCase();
  const titleB = (b.title || "").toLowerCase();
  return titleA.localeCompare(titleB, "de");
}

export function findGlossaryMatches(props, glossary) {
  return matchGroup([props], glossary);
}

export function matchGroup(entries, glossary) {
  if (!glossary || glossary.length === 0) {
    return [];
  }

  const locations = new Set();
  const districts = new Set();
  const areas = new Set();
  const streets = new Set();
  const titles = new Set();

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
