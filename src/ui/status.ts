import type { Criteria, Summary } from "../core/domain.ts";
import { getRequiredElement } from "./dom-refs.ts";
import { el } from "./dom-builder.ts";

const numbers = new Intl.NumberFormat("en");
export const formatCount = (count: number) => numbers.format(count);

export function createResultStatus(stats: HTMLElement) {
  const heading = getRequiredElement("detailsHeading");
  const hint = getRequiredElement("detailsHint");
  const guidance = getRequiredElement("filterHint");
  const coverage = getRequiredElement("coverage");
  const empty = getRequiredElement("emptyResults");
  const filterCount = getRequiredElement("filterCount");
  const chart = getRequiredElement("yearChart");
  const bars = getRequiredElement("decades");
  let bins = new Map<number, number>();

  function draw() {
    const max = Math.max(...bins.values());
    const buttons: HTMLButtonElement[] = [];
    const other: HTMLButtonElement[] = [];
    const current = new Date().getFullYear();

    for (const [year, count] of [...bins].sort(([a], [b]) => a - b)) {
      const bar = el("span", { className: "bar" });
      bar.style.width = `${(100 * count) / max}%`;
      const target = year >= 1840 && year <= current ? buttons : other;
      target.push(
        el("button", { "data-years": `${year}-${year + 9}` }, [
          `${year}–${year + 9}`,
          el("span", {}, bar),
          formatCount(count),
        ]),
      );
    }

    bars.replaceChildren(...buttons);

    if (other.length) {
      const more = el("details", {}, [
        el("summary", {}, "Other dates in the archive"),
        ...other,
      ]);
      more.open = !buttons.length;
      bars.append(more);
    }

    if (!bins.size) {
      bars.textContent = "No dated records match these filters.";
    }
  }

  chart.onbeforetoggle = (event) => {
    if (event.newState === "open") {
      chart.scrollTop = 0;
      draw();
    }
  };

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
    decades,
  }: Omit<Summary, "counts"> & { total: number }) {
    updateStats(stats, matchingRecordCount, total);
    bins = decades;

    if (chart.matches(":popover-open")) {
      draw();
    }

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
      ? `${formatCount(mappedRecordCount)} on map · ${formatCount(unmapped)} without coordinates`
      : "";
  }

  return { pending, show };
}

export function updateStats(
  statsEl: Pick<HTMLElement, "textContent">,
  matchingRecordCount: number,
  total: number,
) {
  statsEl.textContent = `Showing ${formatCount(matchingRecordCount)} of ${formatCount(total)} entries`;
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
