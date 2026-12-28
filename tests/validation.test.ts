import { test } from "node:test";
import assert from "node:assert/strict";
import { validate } from "../scripts/validate-data.ts";
import { boundary } from "../src/core/validation.ts";
import type { Entry } from "../src/core/domain.ts";

function fixture(
  coordinates: number[] | null = null,
  override: Partial<Entry> = {},
) {
  const collection = () => ({ type: "FeatureCollection", features: [] });
  const row: Entry = {
    id: "1",
    signature: "A",
    loc: "a",
    housenumber: 1,
    ...override,
  };
  return {
    "archive.json": [row],
    "addresses.geojson": {
      ...collection(),
      features: [
        {
          type: "Feature",
          properties: { id: "a", status: "todo" },
          geometry: { type: "Point", coordinates },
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

test("validate_Should_RejectGlossaryEntry_If_SubtitleIsNull", () => {
  const data = {
    ...fixture(),
    "glossary.json": [
      {
        title: "Haus",
        url: "https://www.winterthur-glossar.ch/haus",
        subtitle: null,
      },
    ],
  };
  assert.throws(() => validate(data), /glossary.json row 0/);
});

test("boundary_Should_RejectPolygon_If_RingIsOpen", () => {
  assert.equal(
    boundary({
      type: "Feature",
      properties: { district: "West" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [8, 47],
            [9, 47],
            [9, 48],
            [8, 48],
          ],
        ],
      },
    }),
    false,
  );
});

test("validate_Should_ReportUnplacedPoints_If_CoordinatesAreNull", () => {
  assert.equal(validate(fixture()).unplacedPoints, 1);
});

test("validate_Should_ReportTodoPoints_If_CoordinatesArePresent", () => {
  const files = fixture([8.7, 47.5]);
  assert.equal(validate(files).todoPoints, 1);
});

test("validate_Should_RejectDuplicates_If_RecordPairRepeats", () => {
  const files = fixture();
  files["archive.json"].push(...files["archive.json"]);
  assert.throws(() => validate(files), /archive.json row 1/);
});

test("validate_Should_RejectPoint_If_LatitudeExceedsRange", () => {
  const files = fixture([8, 120]);
  assert.throws(() => validate(files), /addresses.geojson feature 0/);
});

test("validate_Should_DiagnoseReversedCoordinates_If_SwapFallsInsideMap", () => {
  assert.throws(
    () => validate(fixture([47.500087, 8.731872])),
    /probable longitude\/latitude reversal/,
  );
});

test("validate_Should_RejectOutlier_If_CoordinatesChangeForKnownId", () => {
  const files = fixture([7.67, 46.29]);
  const point = files["addresses.geojson"].features[0];
  assert.ok(point);
  point.properties.id = "aspstrasse_13";
  assert.throws(() => validate(files), /unreviewed point/);
});

test("validate_Should_ReportMissingJoin_If_ReferenceIsUnknown", () => {
  const files = fixture(null, { loc: ["a", "b"] });
  assert.equal(validate(files).missingReferences, 1);
});

test("validate_Should_RejectPart_If_OutsideParentLocations", () => {
  const files = fixture(null, {
    locationParts: [{ loc: ["b"], housenumbers: ["2"] }],
  });
  assert.throws(() => validate(files), /archive.json row 0/);
});

test("validate_Should_RejectEntry_If_LocationIsMissing", () => {
  assert.throws(
    () =>
      validate({ ...fixture(), "archive.json": [{ id: "2", signature: "B" }] }),
    /archive.json row 0/,
  );
});

test("validate_Should_RejectEntry_If_LocationPartIsMalformed", () => {
  assert.throws(
    () =>
      validate({
        ...fixture(),
        "archive.json": [
          {
            id: "2",
            signature: "B",
            loc: "a",
            locationParts: [{ loc: ["a"], housenumbers: [3] }],
          },
        ],
      }),
    /archive.json row 0/,
  );
});
