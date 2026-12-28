import type { StreetsData } from "../core/streets.ts";
import { populateSelect, el } from "./dom-builder.ts";

export function populateDistrictOptions(
  districtSelectEl: HTMLSelectElement,
  streetsData: StreetsData,
) {
  const sorted = [...streetsData.districts.keys()].sort((a, b) =>
    a.localeCompare(b, "de", { numeric: true }),
  );

  populateSelect(districtSelectEl, sorted, {
    allLabel: "All districts",
    selected: districtSelectEl.value,
  });
}

export function createStreetOptions(
  streetOptionsEl: HTMLDataListElement,
  { districts, neighbourhoods }: StreetsData,
) {
  const all = [...districts.values()].flat();
  const empty: string[] = [];
  const cache = new Map<string[], HTMLOptionElement[]>();
  let current: string[] | undefined;

  return function populateStreetOptions(district = "", neighbourhood = "") {
    const streets = neighbourhood
      ? (neighbourhoods.get(neighbourhood) ?? empty)
      : district
        ? (districts.get(district) ?? empty)
        : all;

    if (current === streets) {
      return;
    }

    let options = cache.get(streets);

    if (!options) {
      options = [...new Set(streets.flatMap(splitStreetListing))]
        .sort((a, b) => a.localeCompare(b, "de"))
        .map((value) => el("option", { value }));
      cache.set(streets, options);
    }

    streetOptionsEl.replaceChildren(...options);
    current = streets;
  };
}

function splitStreetListing(street: string) {
  return String(street)
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);
}
