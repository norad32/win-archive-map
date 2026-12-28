import assert from "node:assert/strict";
import { test } from "node:test";
import { controllerFixture, emptyCatalog } from "./controller.ts";
import type { Entry, Catalog, Criteria } from "../src/core/search.ts";

test("select_Should_DiscardOlderReply_If_SelectionChanged", async () => {
  const first = Promise.withResolvers<Entry[]>();
  const selected: string[] = [];
  const controller = controllerFixture(
    {
      details: (index) =>
        index === 0
          ? first.promise
          : Promise.resolve([{ id: "new", signature: "A", loc: null }]),
    },
    { select: (rows) => selected.push(...rows.map((row) => row.id)) },
  );
  const pending = controller.select(0);
  await controller.select(1);
  first.resolve([{ id: "old", signature: "B", loc: null }]);
  await pending;
  assert.deepEqual(selected, ["new"]);
});

test("load_Should_ApplyLatestInput_If_SearchPrecedesLoad", async () => {
  let query: Criteria | undefined;
  const controller = controllerFixture(
    {
      query: (criteria) => {
        query = criteria;
        return Promise.resolve({ shown: 0, counts: new Uint32Array() });
      },
    },
    {},
  );
  controller.filter({ title: "first" });
  controller.filter({ title: "second" });
  await controller.load();
  assert.deepEqual(query, { title: "second" });
});

test("dispose_Should_PreventRendering_If_LoadIsPending", async () => {
  const pending = Promise.withResolvers<Catalog>();
  let rendered = false;
  const controller = controllerFixture(
    { load: () => pending.promise, dispose() {} },
    {
      ready() {
        rendered = true;
      },
    },
  );
  const load = controller.load();
  controller.dispose();
  pending.resolve(emptyCatalog);
  await load;
  assert.equal(rendered, false);
});
