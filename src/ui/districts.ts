import { Config } from "../core/config.ts";
import { populateSelect, setChildren, el } from "./dom-builder.ts";

import { object, strings } from "../core/validation.ts";

type StreetsData = {
  districts: Map<string, string[]>;
  neighbourhoods: Map<string, string[]>;
};

function lists(value: unknown) {
  if (!object(value)) {
    throw new Error("Invalid street data");
  }

  const result = new Map<string, string[]>();

  for (const [area, streets] of Object.entries(value)) {
    if (!strings(streets)) {
      throw new Error("Invalid street list");
    }

    result.set(area, streets);
  }

  return result;
}

export async function loadStreets(signal?: AbortSignal): Promise<StreetsData> {
  const res = await fetch(Config.STREETS_URL, {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(30000)])
      : AbortSignal.timeout(30000),
    redirect: "error",
    credentials: "omit",
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const data: unknown = await res.json();

  if (!object(data)) {
    throw new Error("Invalid streets");
  }

  return {
    districts: lists(data.districts),
    neighbourhoods: lists(data.neighbourhoods),
  };
}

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
