import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";

import { loadBoundaryData } from "../src/core/boundary.ts";

const shape = {
  type: "Feature",
  geometry: {
    type: "Polygon",
    coordinates: [
      [
        [8, 47],
        [9, 47],
        [9, 48],
        [8, 47],
      ],
    ],
  },
};

const districtGeojson = {
  features: [{ ...shape, properties: { district: "Winterthur-Stadt" } }],
};
const neighbourhoodGeojson = {
  features: [
    { properties: { district: "Winterthur-Stadt", neighbourhood: "Altstadt" } },
    {
      properties: { district: "Winterthur-Stadt", neighbourhood: "Neuwiesen" },
    },
    { properties: { district: "Töss", neighbourhood: "Schlosstal" } },
    { properties: { district: "Töss" } },
  ].map((feature) => ({ ...shape, ...feature })),
};

function mockFetch(handler: (url: string) => Response) {
  globalThis.fetch = (url) =>
    Promise.resolve().then(() =>
      handler(url instanceof Request ? url.url : String(url)),
    );
}

describe("loadBoundaryData", () => {
  beforeEach(() => {
    mockFetch((url) => {
      if (url.includes("districts")) {
        return Response.json(districtGeojson);
      }

      if (url.includes("neighbourhoods")) {
        return Response.json(neighbourhoodGeojson);
      }

      return Response.error();
    });
  });

  it("loadBoundaryData_Should_ReturnBothFeatureSets_If_FetchSucceeds", async () => {
    const data = await loadBoundaryData();

    assert.equal(data.districtFeatures.length, 1);
    assert.equal(data.neighbourhoodFeatures.length, 4);
  });

  it("loadBoundaryData_Should_GroupNeighbourhoodsByDistrict_SortedAlphabetically", async () => {
    const data = await loadBoundaryData();

    assert.deepEqual(data.districtToNeighbourhoods.get("Winterthur-Stadt"), [
      "Altstadt",
      "Neuwiesen",
    ]);
    assert.deepEqual(data.districtToNeighbourhoods.get("Töss"), ["Schlosstal"]);
  });

  it("loadBoundaryData_Should_SkipFeaturesWithoutDistrictOrNeighbourhood", async () => {
    const data = await loadBoundaryData();

    assert.deepEqual(data.districtToNeighbourhoods.get("Töss"), ["Schlosstal"]);
  });

  it("loadBoundaryData_Should_ReturnEmptyFeatures_If_FetchFails", async () => {
    mockFetch(() => {
      throw new Error("network down");
    });

    const data = await loadBoundaryData();

    assert.deepEqual(data.districtFeatures, []);
    assert.deepEqual(data.neighbourhoodFeatures, []);
    assert.equal(data.districtToNeighbourhoods.size, 0);
  });

  it("loadBoundaryData_Should_Rethrow_If_FetchWasAborted", async () => {
    mockFetch(() => {
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    });

    await assert.rejects(() => loadBoundaryData());
  });
});
