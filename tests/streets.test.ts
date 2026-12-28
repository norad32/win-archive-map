import { loadStreets } from "../src/core/streets.ts";
import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";

import { setupDom } from "./dom.ts";

import {
  populateStreetOptions,
  populateDistrictOptions,
} from "../src/ui/districts.ts";

const streetsData = {
  districts: {
    "Winterthur-Stadt": [
      "Römerstrasse",
      "Marktgasse",
      "Bahnhofplatz",
      "Stadthausstrasse/Marktgasse/Untertor",
    ],
    Töss: [
      "Bahnstrasse",
      "Bahnhofplatz",
      "Stadthausstrasse/Marktgasse/Untertor",
    ],
    Other: ["Waldweg"],
  },
  neighbourhoods: {
    Altstadt: [
      "Marktgasse",
      "Bahnhofplatz",
      "Stadthausstrasse/Marktgasse/Untertor",
    ],
    Brühlberg: ["Römerstrasse", "Bahnhofplatz"],
    Schlosstal: ["Bahnstrasse"],
  },
};

describe("loadStreets", () => {
  beforeEach(() => {
    globalThis.fetch = () => Promise.resolve(Response.json(streetsData));
  });

  it("loadStreets_Should_ReturnDistrictAndNeighbourhoodMaps_If_FetchSucceeds", async () => {
    const data = await loadStreets();

    assert.ok(data.districts instanceof Map);
    assert.ok(data.neighbourhoods instanceof Map);
    assert.deepEqual(data.districts.get("Töss"), [
      "Bahnstrasse",
      "Bahnhofplatz",
      "Stadthausstrasse/Marktgasse/Untertor",
    ]);
    assert.deepEqual(data.neighbourhoods.get("Altstadt"), [
      "Marktgasse",
      "Bahnhofplatz",
      "Stadthausstrasse/Marktgasse/Untertor",
    ]);
  });

  it("loadStreets_Should_Throw_If_FetchFails", async () => {
    globalThis.fetch = () => Promise.resolve(Response.error());

    await assert.rejects(() => loadStreets());
  });
});

describe("populateDistrictOptions", () => {
  it("populateDistrictOptions_Should_ListAllDistrictsSorted", () => {
    setupDom();
    const select = document.createElement("select");

    populateDistrictOptions(select, {
      districts: new Map(Object.entries(streetsData.districts)),
      neighbourhoods: new Map(),
    });

    const values = [...select.options].map((o) => o.value);
    assert.deepEqual(values, ["", "Other", "Töss", "Winterthur-Stadt"]);
  });
});

describe("populateStreetOptions", () => {
  let datalist: HTMLDataListElement;

  beforeEach(() => {
    setupDom();
    datalist = document.createElement("datalist");
  });

  function streetValues() {
    return [...datalist.querySelectorAll("option")].map((o) => o.value);
  }

  it("populateStreetOptions_Should_ListAllStreets_If_NoSelection", () => {
    populateStreetOptions(datalist, dataAsMaps(), "", "");

    assert.deepEqual(streetValues(), [
      "Bahnhofplatz",
      "Bahnstrasse",
      "Marktgasse",
      "Römerstrasse",
      "Stadthausstrasse",
      "Untertor",
      "Waldweg",
    ]);
  });

  it("populateStreetOptions_Should_ListDistrictStreets_If_DistrictSelected", () => {
    populateStreetOptions(datalist, dataAsMaps(), "Töss", "");

    assert.deepEqual(streetValues(), [
      "Bahnhofplatz",
      "Bahnstrasse",
      "Marktgasse",
      "Stadthausstrasse",
      "Untertor",
    ]);
  });

  it("populateStreetOptions_Should_ListNeighbourhoodStreets_If_NeighbourhoodSelected", () => {
    populateStreetOptions(
      datalist,
      dataAsMaps(),
      "Winterthur-Stadt",
      "Altstadt",
    );

    assert.deepEqual(streetValues(), [
      "Bahnhofplatz",
      "Marktgasse",
      "Stadthausstrasse",
      "Untertor",
    ]);
  });

  it("populateStreetOptions_Should_ListNeighbourhoodStreets_If_OnlyNeighbourhoodSelected", () => {
    populateStreetOptions(datalist, dataAsMaps(), "", "Schlosstal");

    assert.deepEqual(streetValues(), ["Bahnstrasse"]);
  });

  it("populateStreetOptions_Should_ListEmpty_If_NeighbourhoodUnknown", () => {
    populateStreetOptions(datalist, dataAsMaps(), "", "Nowhere");

    assert.deepEqual(streetValues(), []);
  });
});

function dataAsMaps() {
  return {
    districts: new Map(Object.entries(streetsData.districts)),
    neighbourhoods: new Map(Object.entries(streetsData.neighbourhoods)),
  };
}
