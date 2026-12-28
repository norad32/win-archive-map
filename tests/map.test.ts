import { test } from "node:test";
import assert from "node:assert/strict";
import { tilePath } from "../src/map/imagery.ts";

test("tilePath_Should_UseDecemberEdition_If_HistoricalMap", () => {
  assert.match(
    tilePath("digitalMap", 1850),
    /zeitreihen\/default\/18501231\/3857\/.*\.png$/,
  );
});

test("tilePath_Should_UseSurveyYear_If_HistoricalAerial", () => {
  assert.match(
    tilePath("aerialImage", 1931),
    /swissimage-product\/default\/1931\/3857\/.*\.jpeg$/,
  );
});
