import { extractYearRange } from "../utils/parse.js";

const FILTER_DEBOUNCE_MS = 300;

export function createFilters({ domRefs, dataStore, map, onStatsUpdate }) {
  let filterTimeout;

  function runFilter() {
    const predicate = createFilterPredicate(readFilterFormValues(domRefs));

    const filteredGroups = [];
    const shownIds = new Set();

    for (const group of dataStore.getGroups()) {
      const matchingEntries = group.entries.filter(predicate);

      if (matchingEntries.length === 0) {
        continue;
      }

      filteredGroups.push({
        key: group.key,
        repCoord: group.repCoord,
        entries: matchingEntries,
      });

      // An entry spanning several houses or location parts appears in multiple
      // groups, count each archive record once.
      for (const entry of matchingEntries) {
        shownIds.add(`${entry.id}\u0000${entry.signature ?? ""}`);
      }
    }

    for (const entry of dataStore.getUnlocatedEntries()) {
      if (predicate(entry)) {
        shownIds.add(`${entry.id}\u0000${entry.signature ?? ""}`);
      }
    }

    map.renderGroups(filteredGroups);

    if (onStatsUpdate) {
      onStatsUpdate(shownIds.size, dataStore.getTotalCount());
    }
  }

  function applyFilters() {
    if (!dataStore.isLoaded()) {
      return;
    }

    clearTimeout(filterTimeout);
    filterTimeout = setTimeout(runFilter, FILTER_DEBOUNCE_MS);
  }

  function cancelPending() {
    clearTimeout(filterTimeout);
  }

  return { applyFilters, cancelPending };
}

/** @typedef {{ yearFrom: number, yearTo: number, street?: string, houseNumberFrom?: string, houseNumberTo?: string, district?: string, neighbourhood?: string, title?: string }} FilterCriteria */

export function createFilterPredicate(criteria) {
  const {
    yearFrom,
    yearTo,
    street = "",
    houseNumberFrom = "",
    houseNumberTo = "",
    district = "",
    neighbourhood = "",
    title = "",
  } = criteria;

  const normalizedStreet = street.trim().toLocaleLowerCase();
  const normalizedHouseNumberFrom = houseNumberFrom.trim();
  const normalizedHouseNumberTo = houseNumberTo.trim();
  const normalizedDistrict = district.trim().toLocaleLowerCase();
  const normalizedNeighbourhood = neighbourhood.trim().toLocaleLowerCase();
  const titleWords = title
    .toLocaleLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return (props) =>
    yearInRange(props, yearFrom, yearTo) &&
    streetIncludes(props, normalizedStreet) &&
    houseNumberInRange(
      props,
      normalizedHouseNumberFrom,
      normalizedHouseNumberTo,
    ) &&
    districtEquals(props, normalizedDistrict) &&
    neighbourhoodEquals(props, normalizedNeighbourhood) &&
    titleIncludesAllWords(props, titleWords);
}

function yearInRange(props, from, to) {
  const hasFrom = Number.isFinite(from);
  const hasTo = Number.isFinite(to);

  if (!hasFrom && !hasTo) {
    return true;
  }

  const yearRange = extractYearRange(props.year);

  if (!yearRange) {
    return false;
  }

  if (hasFrom && !hasTo) {
    return from >= yearRange.start && from <= yearRange.end;
  }

  if (!hasFrom && hasTo) {
    return to >= yearRange.start && to <= yearRange.end;
  }

  return yearRange.start <= to && yearRange.end >= from;
}

function streetIncludes(props, street) {
  if (!street) {
    return true;
  }

  return String(props.street ?? "")
    .split("/")
    .some((part) => streetMatches(part.trim().toLocaleLowerCase(), street));
}

function streetMatches(candidate, street) {
  if (candidate === street) {
    return true;
  }

  return (
    /^\d+$/u.test(street) &&
    /^\d+\p{L}$/u.test(candidate) &&
    candidate.slice(0, -1) === street
  );
}

function houseNumberInRange(props, from, to) {
  if (!from && !to) {
    return true;
  }

  if (!props.housenumber) {
    return false;
  }

  const hasFrom = from !== "";
  const hasTo = to !== "";
  const ranges = extractHouseNumberRanges(props.housenumber);

  if (ranges.length === 0) {
    return false;
  }

  const fromNumber = Number.parseInt(from, 10);
  const toNumber = Number.parseInt(to, 10);

  if (hasFrom && !hasTo) {
    return (
      Number.isFinite(fromNumber) &&
      ranges.some(
        (range) => range.start === fromNumber && range.end === fromNumber,
      )
    );
  }

  if (!hasFrom && hasTo) {
    return (
      Number.isFinite(toNumber) &&
      ranges.some((range) => range.start === toNumber && range.end === toNumber)
    );
  }

  return ranges.some(
    (range) => range.start <= toNumber && range.end >= fromNumber,
  );
}

function extractHouseNumberRanges(value) {
  return [...String(value).matchAll(/(\d+)(?:\s*-\s*(\d+))?/gu)].map(
    ([, startValue, endValue]) => {
      const start = Number.parseInt(startValue, 10);
      const end = endValue ? Number.parseInt(endValue, 10) : start;
      return { start: Math.min(start, end), end: Math.max(start, end) };
    },
  );
}

function districtEquals(props, district) {
  if (!district) {
    return true;
  }

  return (
    String(props.district ?? "")
      .trim()
      .toLocaleLowerCase() === district
  );
}

function neighbourhoodEquals(props, neighbourhood) {
  if (!neighbourhood) {
    return true;
  }

  return (
    String(props.neighbourhood ?? "")
      .trim()
      .toLocaleLowerCase() === neighbourhood
  );
}

function titleIncludesAllWords(props, words) {
  if (words.length === 0) {
    return true;
  }

  const title = String(props.title ?? "").toLocaleLowerCase();
  return words.every((word) => title.includes(word));
}

function parseYearBound(rawValue, fallback) {
  if (rawValue === "") {
    return fallback;
  }

  const parsed = Number.parseInt(rawValue, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function readFilterFormValues(domRefs) {
  return {
    yearFrom: parseYearBound(domRefs.yearFromEl.value, -Infinity),
    yearTo: parseYearBound(domRefs.yearToEl.value, Infinity),
    street: domRefs.streetInputEl.value.trim(),
    houseNumberFrom: domRefs.streetFromEl.value.trim(),
    houseNumberTo: domRefs.streetToEl.value.trim(),
    district: domRefs.districtSelectEl.value.trim(),
    neighbourhood: domRefs.neighbourhoodSelectEl.value.trim(),
    title: domRefs.titleSearchEl.value.trim(),
  };
}
