import { Config } from "./config.ts";
import { boundary, features, type Boundary } from "./validation.ts";
import { requestJson } from "./request.ts";
import { AppFailure, categorize } from "./failure.ts";
type LayerKey = "districtFeatures" | "neighbourhoodFeatures";
export type BoundaryData = Record<LayerKey, Boundary[]> & {
  districtToNeighbourhoods: Map<string, string[]>;
  errors: AppFailure[];
};

export async function loadBoundaryData(
  signal?: AbortSignal,
  onChange?: (state: BoundaryData) => void,
) {
  const state: BoundaryData = {
    districtFeatures: [],
    neighbourhoodFeatures: [],
    districtToNeighbourhoods: new Map(),
    errors: [],
  };

  async function load(key: LayerKey, url: string) {
    try {
      state[key] = await fetchBoundaryFeatures(url, signal);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw error;
      }

      state.errors.push(new AppFailure(categorize(error, "validation")));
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

async function fetchBoundaryFeatures(url: string, signal?: AbortSignal) {
  const response = await requestJson(url, signal);
  const data = features(response.data);

  if (!data.every(boundary)) {
    throw new AppFailure("validation");
  }

  return data;
}

function buildDistrictToNeighbourhoodsMap(neighbourhoodFeatures: Boundary[]) {
  const districtMap = new Map<string, string[]>();

  for (const feature of neighbourhoodFeatures) {
    const { district, neighbourhood } = feature.properties ?? {};

    if (!district || !neighbourhood) {
      continue;
    }

    const list = districtMap.get(district) ?? [];
    list.push(neighbourhood);
    districtMap.set(district, list);
  }

  for (const list of districtMap.values()) {
    list.sort((a, b) => a.localeCompare(b));
  }

  return districtMap;
}
