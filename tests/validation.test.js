import { test } from "node:test";
import assert from "node:assert/strict";
import { validate } from "../scripts/validate-data.js";

function fixture() {
  const collection = () => ({ type: "FeatureCollection", features: [] });
  return {
    "archive.json": [{ id: "1", signature: "A", loc: "a", housenumber: 1 }],
    "addresses.geojson": {
      ...collection(),
      features: [
        {
          type: "Feature",
          properties: { id: "a", status: "todo" },
          geometry: { type: "Point", coordinates: null },
        },
      ],
    },
    "locations.geojson": collection(),
    "streets.json": { districts: {}, neighbourhoods: {} },
    "districts.geojson": collection(),
    "neighbourhoods.geojson": collection(),
    "glossary.json": [],
  };
}

test("validate_Should_ReportUnplacedPoints_If_CoordinatesAreNull", () => {
  assert.equal(validate(fixture()).unplacedPoints, 1);
});

test("validate_Should_ReportTodoPoints_If_CoordinatesArePresent", () => {
  const files = fixture();
  files["addresses.geojson"].features[0].geometry.coordinates = [8.7, 47.5];
  assert.equal(validate(files).todoPoints, 1);
});

test("validate_Should_RejectDuplicates_If_RecordPairRepeats", () => {
  const files = fixture();
  files["archive.json"].push(files["archive.json"][0]);
  assert.throws(() => validate(files), /archive.json row 1/);
});

test("validate_Should_RejectPoint_If_LatitudeExceedsRange", () => {
  const files = fixture();
  files["addresses.geojson"].features[0].geometry.coordinates = [8, 120];
  assert.throws(() => validate(files), /addresses.geojson feature 0/);
});

test("validate_Should_ReportMissingJoin_If_ReferenceIsUnknown", () => {
  const files = fixture();
  files["archive.json"][0].loc = ["a", "b"];
  assert.equal(validate(files).missingReferences, 1);
});

test("validate_Should_RejectPart_If_OutsideParentLocations", () => {
  const files = fixture();
  files["archive.json"][0].locationParts = [
    { loc: ["b"], housenumbers: ["2"] },
  ];
  assert.throws(() => validate(files), /archive.json row 0/);
});
