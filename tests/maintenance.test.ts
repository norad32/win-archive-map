import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Config } from "../src/core/config.ts";
import {
  createFilterPredicate,
  createRecordIndexer,
} from "../src/core/filter.ts";

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/maintenance.json", import.meta.url), "utf8"),
) as {
  bounds: number[][];
  houses: Record<string, string[]>;
};

test("Config_Should_MatchGeocodingBounds", () => {
  assert.deepEqual(Config.MAP_MAX_BOUNDS, fixture.bounds);
});

test("createFilterPredicate_Should_MatchExpandedHouseNumbers_If_AddressIsComposite", () => {
  const indexRecord = createRecordIndexer();

  for (const [housenumber, expected] of Object.entries(fixture.houses)) {
    const row = indexRecord(
      { id: "1", signature: "S", loc: null, housenumber },
      0,
    );
    const numbers = new Set(
      expected.map((house) => Number.parseInt(house, 10)),
    );

    for (let number = 1; number <= 91; number++) {
      const matches = createFilterPredicate({
        houseNumberFrom: String(number),
      });
      assert.equal(
        matches(row),
        numbers.has(number),
        `${housenumber} at ${number}`,
      );
    }
  }
});
