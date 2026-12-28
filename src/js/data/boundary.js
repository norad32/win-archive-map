import { Config } from "../../core/config.ts";

export async function loadBoundaryData(signal, onChange) {
  const state = {
    districtFeatures: [],
    neighbourhoodFeatures: [],
    districtToNeighbourhoods: new Map(),
    errors: [],
  };

  async function load(key, url) {
    try {
      state[key] = await fetchBoundaryFeatures(url, signal);
    } catch (error) {
      if (error.name === "AbortError") {
        throw error;
      }

      state.errors.push(key);
    }

    state.districtToNeighbourhoods = buildDistrictToNeighbourhoodsMap(
      state.neighbourhoodFeatures,
    );
    onChange?.(state);
  }

  await Promise.all([
    load("districtFeatures", Config.DISTRICTS_GEOJSON_URL),
    load("neighbourhoodFeatures", Config.NEIGHBOURHOODS_GEOJSON_URL),
  ]);
  return state;
}

async function fetchBoundaryFeatures(url, signal) {
  const response = await fetch(url, {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(30000)])
      : undefined,
    redirect: "error",
    credentials: "omit",
  });

  if (!response.ok) {
    throw new Error("Boundary unavailable");
  }

  const data = await response.json();

  if (!Array.isArray(data.features)) {
    throw new Error("Invalid boundary");
  }

  return data.features;
}

function buildDistrictToNeighbourhoodsMap(neighbourhoodFeatures) {
  const districtMap = new Map();

  for (const feature of neighbourhoodFeatures) {
    const { district, neighbourhood } = feature.properties ?? {};

    if (!district || !neighbourhood) {
      continue;
    }

    if (!districtMap.has(district)) {
      districtMap.set(district, []);
    }

    districtMap.get(district).push(neighbourhood);
  }

  for (const list of districtMap.values()) {
    list.sort((a, b) => a.localeCompare(b));
  }

  return districtMap;
}
