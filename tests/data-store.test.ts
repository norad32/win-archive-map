import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";

import { loadRecords, createArchive } from "../src/core/archive.ts";
import type { Entry } from "../src/core/domain.ts";

const entries = [
  { id: "1", signature: "A", loc: "römerstrasse_8", year: "1956" },
  { id: "2", signature: "B", loc: "römerstrasse_8", year: "1970" },
  { id: "3", signature: "C", loc: null, year: "1980" },
];
type Points = {
  features: {
    type: string;
    geometry: { type: string; coordinates: number[] };
    properties: { id: string; [name: string]: string };
  }[];
};
const addressFeatures: Points["features"] = [
  {
    type: "Feature",
    geometry: { type: "Point", coordinates: [8.735, 47.5] },
    properties: {
      id: "römerstrasse_8",
      street: "Römerstrasse",
      housenumber: "8",
    },
  },
];

function mockUrls({
  archive = entries,
  addresses = { features: addressFeatures },
  locations = { features: [] },
}: {
  archive?: Entry[];
  addresses?: Points;
  locations?: Points;
}) {
  globalThis.fetch = (input) => {
    const url = input instanceof Request ? input.url : String(input);
    const data = url.includes("archive.json")
      ? archive
      : url.includes("addresses")
        ? addresses
        : locations;
    return Promise.resolve(Response.json(data));
  };
}

describe("loadRecords", () => {
  beforeEach(() => {
    mockUrls({});
  });

  it("loadRecords_Should_GroupRecords_If_LoadSucceeds", async () => {
    const { groups } = await loadRecords();
    assert.equal(groups.length, 1);
  });

  it("loadRecords_Should_SeparateUnlocatedEntries_If_LocIsNull", async () => {
    const { unplaced } = await loadRecords();
    assert.deepEqual(
      unplaced.map((row) => row.id),
      ["3"],
    );
  });

  it("load_Should_ExcludeUnlocatedRecordsFromTotal", async () => {
    const result = await createArchive("").load();
    assert.equal(result.total, 2);
  });

  it("loadRecords_Should_Reject_If_ArchiveFetchFails", async () => {
    globalThis.fetch = () => Promise.resolve(Response.error());
    await assert.rejects(loadRecords());
  });

  it("loadRecords_Should_PlaceSplitLocationPartsOnTheirOwnGroups", async () => {
    const splitEntry = {
      id: "range-1",
      signature: "042119",
      title: "Bahnhofstrasse 1-5",
      year: "1950",
      street: "Bahnhofstrasse",
      loc: ["bahnhofstrasse_1", "bahnhofstrasse_3", "bahnhofstrasse_5"],
      locationParts: [
        {
          district: "Winterthur-Stadt",
          neighbourhood: "Altstadt",
          housenumbers: ["1", "3"],
          loc: ["bahnhofstrasse_1", "bahnhofstrasse_3"],
        },
        {
          district: "Veltheim",
          neighbourhood: "Rosenberg",
          housenumbers: ["5"],
          loc: ["bahnhofstrasse_5"],
        },
      ],
    };
    mockUrls({
      archive: [splitEntry],
      addresses: {
        features: [
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [8.7, 47.5] },
            properties: { id: "bahnhofstrasse_1" },
          },
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [8.701, 47.501] },
            properties: { id: "bahnhofstrasse_3" },
          },
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [8.702, 47.502] },
            properties: { id: "bahnhofstrasse_5" },
          },
        ],
      },
    });
    const { groups } = await loadRecords();
    assert.equal(groups.length, 3);
    assert.equal(
      groups.find((g) => g.key === "bahnhofstrasse_1")?.entries[0]?.district,
      "Winterthur-Stadt",
    );
    assert.equal(
      groups.find((g) => g.key === "bahnhofstrasse_5")?.entries[0]?.district,
      "Veltheim",
    );
  });

  it("loadRecords_Should_MergeLocationsFromLocationsFile_If_Provided", async () => {
    mockUrls({
      archive: [
        { id: "4", signature: "D", loc: "poi:stadtgarten", year: "1990" },
      ],
      locations: {
        features: [
          {
            type: "Feature",
            geometry: { type: "Point", coordinates: [8.6, 47.45] },
            properties: { id: "poi:stadtgarten", name: "Stadtgarten" },
          },
        ],
      },
    });

    const { groups } = await loadRecords();
    assert.ok(groups.some((g) => g.key === "poi:stadtgarten"));
  });
});
