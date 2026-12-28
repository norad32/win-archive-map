import { Config } from "../config.js";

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
    const res = await fetch(Config.GLOSSARY_URL);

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
    .replace(/[\u0300-\u036f]/g, "") // strip accents
    .replace(/[^\w\s/-]/g, " ") // keep '-' and '/' for number ranges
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

function matchesLocation(entry, locations) {
  return locations.some((location) => entry._locs.includes(location));
}

function matchesStreet(entry, street) {
  if (!street) {
    return false;
  }

  return entry._streets.includes(street);
}

function matchesTags(entry, normTitle) {
  if (!normTitle) {
    return false;
  }

  return entry._tags.some((tag) => tag && normTitle.includes(tag));
}

function matchesDistrictOrNeighbourhood(entry, district, neighbourhood) {
  const normDistrict = normalize(district);
  const normNeighbourhood = normalize(neighbourhood);

  return (
    (!!normDistrict && entry._districts.includes(normDistrict)) ||
    (!!normNeighbourhood && entry._neighbourhoods.includes(normNeighbourhood))
  );
}

function compareAlphabetically(a, b) {
  const titleA = (a.title || "").toLowerCase();
  const titleB = (b.title || "").toLowerCase();
  return titleA.localeCompare(titleB, "de");
}

export function findGlossaryMatches(props, glossary) {
  if (!glossary || glossary.length === 0) {
    return [];
  }

  const normTitle = normalize(props.title);
  const locations = toArray(props.loc).map((loc) => String(loc).trim());
  const streets = toArray(props.street).map(normalize).filter(Boolean);

  const results = glossary.filter(
    (entry) =>
      matchesLocation(entry, locations) ||
      streets.some((street) => matchesStreet(entry, street)) ||
      matchesTags(entry, normTitle) ||
      matchesDistrictOrNeighbourhood(
        entry,
        props.district,
        props.neighbourhood,
      ),
  );

  return results.sort(compareAlphabetically);
}
