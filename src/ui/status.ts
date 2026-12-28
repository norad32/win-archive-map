import type { Criteria, Summary } from "../core/domain.ts";
import { getRequiredElement } from "./dom-refs.ts";

export function createResultStatus(stats: HTMLElement) {
  const heading = getRequiredElement("detailsHeading");
  const hint = getRequiredElement("detailsHint");
  const guidance = getRequiredElement("filterHint");
  const coverage = getRequiredElement("coverage");
  const empty = getRequiredElement("emptyResults");
  const filterCount = getRequiredElement("filterCount");
  let criteria: Criteria = {};

  function pending(values: Criteria) {
    criteria = values;
    empty.hidden = true;
    const count = [
      values.title,
      values.street,
      values.district,
      values.neighbourhood,
      values.houseNumberFrom || values.houseNumberTo,
      Number.isFinite(values.yearFrom) || Number.isFinite(values.yearTo),
    ].filter(Boolean).length;
    filterCount.textContent = count ? String(count) : "";
    return count;
  }

  function show({
    matchingRecordCount,
    mappedRecordCount,
    total,
  }: Omit<Summary, "counts"> & { total: number }) {
    updateStats(stats, matchingRecordCount, total);
    empty.hidden = matchingRecordCount !== 0;

    if (!matchingRecordCount) {
      guidance.textContent = filterHint(criteria);
    }

    if (mappedRecordCount) {
      heading.textContent = "Explore a location";
      hint.textContent =
        "Select a marker on the map to see its archive records.";
    } else {
      heading.textContent = "No mapped records";
      hint.textContent = matchingRecordCount
        ? "The matching records have no coordinates. Change the filters to find locations on the map."
        : "Change the filters to find records on the map.";
    }

    const unmapped = matchingRecordCount - mappedRecordCount;
    coverage.textContent = unmapped
      ? `${mappedRecordCount} on map · ${unmapped} without coordinates`
      : "";
  }

  return { pending, show };
}

export function updateStats(
  statsEl: Pick<HTMLElement, "textContent">,
  matchingRecordCount: number,
  total: number,
) {
  statsEl.textContent = `Showing ${matchingRecordCount} of ${total} entries`;
}

export function updateLastUpdated(
  lastUpdatedEl: Pick<HTMLElement, "textContent"> | null,
  lastUpdated: Date | null,
) {
  if (!lastUpdatedEl) {
    return;
  }

  const formatted = formatLastUpdated(lastUpdated);
  lastUpdatedEl.textContent = formatted ? `Last updated: ${formatted}` : "";
}

function formatLastUpdated(date: Date | null) {
  if (!date || Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function filterHint(criteria: Criteria) {
  if ((criteria.yearFrom ?? -Infinity) > (criteria.yearTo ?? Infinity)) {
    return "The start year must be earlier than or equal to the end year.";
  }

  if (criteria.houseNumberFrom || criteria.houseNumberTo) {
    return "Check the house number or leave both number fields blank.";
  }

  if (criteria.street) {
    return "Choose a full street name from the suggestions or clear the street.";
  }

  if (Number.isFinite(criteria.yearFrom) || Number.isFinite(criteria.yearTo)) {
    return "Try a wider photo year range or leave one end blank.";
  }

  return criteria.title
    ? "Try fewer words or check the spelling."
    : "Choose a wider area or clear the filters.";
}
