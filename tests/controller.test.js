import assert from "node:assert/strict";
import { test } from "node:test";
import { createController } from "../src/app/controller.ts";

test("select_Should_DiscardOlderReply_If_SelectionChanged", async () => {
  const first = Promise.withResolvers();
  const selected = [];
  const controller = createController(
    {
      details: (index) =>
        index === 0 ? first.promise : Promise.resolve(["new"]),
    },
    { select: (rows) => selected.push(...rows) },
  );
  const pending = controller.select(0);
  await controller.select(1);
  first.resolve(["old"]);
  await pending;
  assert.deepEqual(selected, ["new"]);
});

test("load_Should_ApplyLatestInput_If_SearchPrecedesLoad", async () => {
  let query;
  const controller = createController(
    {
      load: async () => ({ total: 0, points: [] }),
      query: async (criteria) => {
        query = criteria;
        return { shown: 0, counts: [] };
      },
    },
    { ready() {}, render() {} },
  );
  controller.filter({ title: "first" });
  controller.filter({ title: "second" });
  await controller.load();
  assert.deepEqual(query, { title: "second" });
});

test("dispose_Should_PreventRendering_If_LoadIsPending", async () => {
  const pending = Promise.withResolvers();
  let rendered = false;
  const controller = createController(
    { load: () => pending.promise, dispose() {} },
    {
      ready() {
        rendered = true;
      },
    },
  );
  const load = controller.load();
  controller.dispose();
  pending.resolve({});
  await load;
  assert.equal(rendered, false);
});
