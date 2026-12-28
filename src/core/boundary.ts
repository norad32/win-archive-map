import { Config } from "./config.ts";
import { coordinate, features, object } from "./validation.ts";
import type { Feature, Polygon, MultiPolygon } from "geojson";

export type Boundary = Feature<
  Polygon | MultiPolygon,
  { district: string; neighbourhood?: string }
>;
type LayerKey = "districtFeatures" | "neighbourhoodFeatures";
export type BoundaryData = Record<LayerKey, Boundary[]> & {
  districtToNeighbourhoods: Map<string, string[]>;
  errors: LayerKey[];
};

function polygon(rings: unknown) {
  return (
    Array.isArray(rings) &&
    rings.length > 0 &&
    rings.every(
      (ring: unknown) =>
        Array.isArray(ring) && ring.length >= 4 && ring.every(coordinate),
    )
  );
}

function boundary(value: unknown): value is Boundary {
  if (
    !object(value) ||
    value.type !== "Feature" ||
    !object(value.properties) ||
    !object(value.geometry)
  ) {
    return false;
  }

  const { neighbourhood, district } = value.properties;
  const { type, coordinates } = value.geometry;
  return (
    typeof district === "string" &&
    (neighbourhood === undefined || typeof neighbourhood === "string") &&
    (type === "Polygon"
      ? polygon(coordinates)
      : type === "MultiPolygon" &&
        Array.isArray(coordinates) &&
        coordinates.length > 0 &&
        coordinates.every(polygon))
  );
}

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

async function fetchBoundaryFeatures(url: string, signal?: AbortSignal) {
  const response = await fetch(url, {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(30000)])
      : AbortSignal.timeout(30000),
    redirect: "error",
    credentials: "omit",
  });

  if (!response.ok) {
    throw new Error("Boundary unavailable");
  }

  const data = features(await response.json());

  if (!data.every(boundary)) {
    throw new Error("Invalid boundary");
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
