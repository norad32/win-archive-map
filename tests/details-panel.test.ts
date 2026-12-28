import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";

import { setupDom } from "./dom.ts";

import { showDetails } from "../src/ui/details-panel.ts";

describe("showDetails", () => {
  beforeEach(() => {
    setupDom();
    globalThis.fetch = () => Promise.resolve(Response.json([]));
  });

  it("showDetails_Should_OmitRowsWithNullOrEmptyProperties", async () => {
    const details = document.createElement("section");

    await showDetails(details, [
      {
        id: "1",
        loc: null,
        signature: "042119",
        title: "Historic building",
        year: null,
        street: "",
        housenumber: null,
        district: "Winterthur-Stadt",
        neighbourhood: null,
      },
    ]);

    const labels = [...details.querySelectorAll(".entry-block .key")].map(
      (cell) => cell.textContent,
    );
    const values = [
      ...details.querySelectorAll<HTMLTableRowElement>(".entry-block table tr"),
    ].map((row) => row.cells[1]?.textContent);

    assert.deepEqual(labels, ["District"]);
    assert.deepEqual(values, ["Winterthur-Stadt"]);
  });

  it("showDetails_Should_RenderEveryMetadataRow_If_AllPropertiesPresent", async () => {
    const details = document.createElement("section");

    await showDetails(details, [
      {
        id: "2",
        loc: "marktgasse_8",
        signature: "042120",
        title: "Historic building",
        year: "1900",
        street: "Marktgasse",
        housenumber: "8",
        district: "Winterthur-Stadt",
        neighbourhood: "Altstadt",
      },
    ]);

    const labels = [...details.querySelectorAll(".entry-block .key")].map(
      (cell) => cell.textContent,
    );

    assert.deepEqual(labels, [
      "Year",
      "Street",
      "House number",
      "District",
      "Neighbourhood",
    ]);
  });

  it("showDetails_Should_OmitAllMetadataRows_If_AllPropertiesAreNull", async () => {
    const details = document.createElement("section");

    await showDetails(details, [
      {
        id: "3",
        loc: null,
        signature: "042121",
        title: "Portrait",
        year: null,
        street: null,
        housenumber: null,
        district: null,
        neighbourhood: null,
      },
    ]);

    assert.equal(details.querySelectorAll(".entry-block table tr").length, 0);
  });
});
