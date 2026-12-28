import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";

import { setupDom } from "./dom.ts";

import { updateNeighbourhoodOptions } from "../src/ui/neighbourhood-select.ts";

describe("updateNeighbourhoodOptions", () => {
  let select: HTMLSelectElement;
  const districtMap = new Map([
    ["Winterthur-Stadt", ["Neuwiesen", "Altstadt"]],
    ["Töss", ["Schlosstal"]],
  ]);

  beforeEach(() => {
    setupDom();
    select = document.createElement("select");
  });

  it("updateNeighbourhoodOptions_Should_ListAllSorted_If_NoDistrictSelected", () => {
    updateNeighbourhoodOptions(select, districtMap, "");

    const values = [...select.options].map((o) => o.value);
    assert.deepEqual(values, ["", "Altstadt", "Neuwiesen", "Schlosstal"]);
  });

  it("updateNeighbourhoodOptions_Should_ListDistrictOnly_If_DistrictSelected", () => {
    updateNeighbourhoodOptions(select, districtMap, "Töss");

    const values = [...select.options].map((o) => o.value);
    assert.deepEqual(values, ["", "Schlosstal"]);
  });

  it("updateNeighbourhoodOptions_Should_MarkPreviousValueSelected_If_StillAvailable", () => {
    updateNeighbourhoodOptions(select, districtMap, "Winterthur-Stadt");
    select.value = "Altstadt";
    updateNeighbourhoodOptions(select, districtMap, "Winterthur-Stadt");

    const selected = [...select.options].find(
      (o) => o.defaultSelected && o.value !== "",
    );
    assert.equal(selected?.value, "Altstadt");
  });

  it("updateNeighbourhoodOptions_Should_ResetSelection_If_NotAvailable", () => {
    updateNeighbourhoodOptions(select, districtMap, "Winterthur-Stadt");
    updateNeighbourhoodOptions(select, districtMap, "Töss");

    const selected = [...select.options].filter((o) => o.defaultSelected);
    assert.equal(selected.length, 1);
    assert.equal(selected[0]?.value, "");
  });
});
