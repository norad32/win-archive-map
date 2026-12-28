import assert from "node:assert/strict";
import { createController } from "../src/app/controller.ts";
import type { Archive, Catalog } from "../src/core/domain.ts";

export const emptyCatalog: Catalog = {
  points: [],
  total: 0,
  lastUpdated: null,
  partial: false,
};

export function controllerFixture(
  archive: Partial<Archive>,
  view: Partial<Parameters<typeof createController>[1]>,
) {
  return createController(
    {
      load: () => Promise.resolve(emptyCatalog),
      query: () =>
        Promise.resolve({
          counts: new Uint32Array(),
          matchingRecordCount: 0,
          mappedRecordCount: 0,
          decades: new Map(),
        }),
      details: () => Promise.resolve([]),
      dispose() {},
      ...archive,
    },
    {
      ready() {},
      fitToResults() {},
      render: () => Promise.resolve(),
      select() {},
      error: () => assert.fail("Unexpected controller error"),
      ...view,
    },
  );
}
