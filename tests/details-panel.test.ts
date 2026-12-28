import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";

import { setupDom } from "./dom.ts";

import { showDetails } from "../src/ui/details-panel.ts";

describe("showDetails", () => {
  beforeEach(() => {
    setupDom();
    globalThis.fetch = () => Promise.resolve(Response.json([]));
  });

  it("showDetails_Should_KeepEntryOrder_If_RenderedInBatches", async () => {
    const details = document.createElement("section");
    const entries = Array.from({ length: 53 }, (_, index) => ({
      id: String(index),
      title: `Title ${index}`,
      signature: "S",
      loc: null,
    }));

    await showDetails(details, entries);

    assert.deepEqual(
      [...details.querySelectorAll("h3")].map((h) => h.textContent),
      entries.map((entry) => entry.title),
    );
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

  it("showDetails_Should_FillEachTemplateWithItsOwnMetadata", async () => {
    const details = document.createElement("section");
    await showDetails(details, [
      { id: "1", signature: "A", loc: null, year: "1910" },
      { id: "2", signature: "B", loc: null, street: "<street>" },
      { id: "3", signature: "C", loc: null, year: "1930" },
    ]);

    assert.deepEqual(
      [...details.querySelectorAll("tr")].map((row) => row.textContent),
      ["Year1910", "Street<street>", "Year1930"],
    );
  });

  it("showDetails_Should_OmitSignatureLink_If_TemplateShapeChanges", async () => {
    const details = document.createElement("section");
    await showDetails(details, [
      { id: "1", signature: "A", loc: null },
      { id: "2", signature: " ", loc: null },
      { id: "3", signature: "C", loc: null },
    ]);

    assert.deepEqual(
      [...details.querySelectorAll<HTMLAnchorElement>(".btn-primary")].map(
        (link) => new URL(link.href).searchParams.get("query"),
      ),
      ["A", "C"],
    );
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
