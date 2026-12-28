import type { StreetsData } from "../core/streets.ts";
import { populateSelect, setChildren, el } from "./dom-builder.ts";

export function populateDistrictOptions(
  districtSelectEl: HTMLSelectElement,
  streetsData: StreetsData,
) {
  const sorted = [...streetsData.districts.keys()].sort((a, b) =>
    a.localeCompare(b, "de", { numeric: true }),
  );

  populateSelect(districtSelectEl, sorted, {
    selected: districtSelectEl.value,
  });
}

export function populateStreetOptions(
  streetOptionsEl: HTMLDataListElement,
  streetsData: StreetsData,
  districtVal = "",
  neighbourhoodVal = "",
) {
  let streets;

  if (neighbourhoodVal) {
    streets = streetsData.neighbourhoods.get(neighbourhoodVal) ?? [];
  } else if (districtVal) {
    streets = streetsData.districts.get(districtVal) ?? [];
  } else {
    streets = [...new Set([...streetsData.districts.values()].flat())];
  }

  const sorted = [...new Set(streets.flatMap(splitStreetListing))].sort(
    (a, b) => a.localeCompare(b, "de"),
  );

  const options = sorted.map((s) => el("option", { value: s }));

  setChildren(streetOptionsEl, options);
}

function splitStreetListing(street: string) {
  return String(street)
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);
}
