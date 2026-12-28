import assert from "node:assert/strict";
import { test } from "node:test";
import { controllerFixture, emptyCatalog } from "./controller.ts";
import { AppFailure } from "../src/core/failure.ts";
import type { Entry, Catalog, Criteria } from "../src/core/domain.ts";

test("load_Should_ForwardCategoryOnly_If_ValidationFails", async () => {
  const errors: unknown[] = [];
  const controller = controllerFixture(
    { load: () => Promise.reject(new AppFailure("validation")) },
    { error: (category) => errors.push(category) },
  );
  await controller.load();
  assert.deepEqual(errors, ["validation"]);
});

test("load_Should_OmitPrivateValues_If_RenderingFails", async () => {
  const errors: unknown[] = [];
  const controller = controllerFixture(
    {},
    {
      render: () => Promise.reject(new Error("sensitive query")),
      error: (category) => errors.push(category),
    },
  );
  await controller.load();
  assert.deepEqual(errors, ["rendering"]);
});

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
        return Promise.resolve({
          matchingRecordCount: 0,
          mappedRecordCount: 0,
          decades: new Map(),
          counts: new Uint32Array(),
        });
      },
    },
    {},
  );
  controller.filter({ title: "first" });
  controller.filter({ title: "second" });
  await controller.load();
  assert.deepEqual(query, { title: "second" });
});

test("filter_Should_CancelRenderingBeforeDebounce_If_RenderPending", async () => {
  const started = Promise.withResolvers<AbortSignal>();
  const pending = Promise.withResolvers<void>();
  const controller = controllerFixture(
    {},
    {
      render({ signal }) {
        started.resolve(signal);
        return pending.promise;
      },
    },
  );
  const load = controller.load();
  const signal = await started.promise;

  try {
    controller.filter({ title: "next" });
    assert.equal(signal.aborted, true);
  } finally {
    controller.dispose();
    pending.resolve();
    await load;
  }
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

test("fitToResults_Should_WaitForLatestRender_If_FirstRenderIsCancelled", async () => {
  const started = Promise.withResolvers<void>();
  const first = Promise.withResolvers<void>();
  const fitted = Promise.withResolvers<void>();
  const events: string[] = [];
  const controller = controllerFixture(
    {},
    {
      async render({ isUnfiltered }) {
        if (isUnfiltered) {
          started.resolve();
          await first.promise;
        } else {
          events.push("latest");
        }
      },
      fitToResults() {
        events.push("fit");
        fitted.resolve();
      },
    },
  );
  const load = controller.load();
  await started.promise;
  controller.filter({ street: "Museumstrasse" });
  controller.fitToResults();
  first.resolve();
  await load;
  await fitted.promise;
  assert.deepEqual(events, ["latest", "fit"]);
});
