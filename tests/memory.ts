import assert from "node:assert/strict";
import { chromium, type Page, type Browser } from "@playwright/test";
import { serve } from "./server.ts";
import { object } from "../src/core/validation.ts";

declare global {
  interface Window {
    lastRow?: Element | null;
  }
}

async function workerHeap(browser: Browser) {
  const cdp = await browser.newBrowserCDPSession();
  const { targetInfos } = await cdp.send("Target.getTargets");
  const workers = targetInfos.filter((target) => target.type === "worker");
  assert.equal(workers.length, 1);
  assert.ok(workers[0]);
  const { sessionId } = await cdp.send("Target.attachToTarget", {
    targetId: workers[0].targetId,
  });

  async function send(id: number, method: string) {
    const pending = Promise.withResolvers<unknown>();

    function receive(event: { message: string; sessionId: string }) {
      const message: unknown = JSON.parse(event.message);

      if (
        event.sessionId === sessionId &&
        object(message) &&
        message.id === id
      ) {
        cdp.off("Target.receivedMessageFromTarget", receive);
        pending.resolve(message.result);
      }
    }

    cdp.on("Target.receivedMessageFromTarget", receive);
    await cdp.send("Target.sendMessageToTarget", {
      sessionId,
      message: JSON.stringify({ id, method }),
    });
    return pending.promise;
  }

  try {
    await send(1, "HeapProfiler.collectGarbage");
    const usage = await send(2, "Runtime.getHeapUsage");
    assert.ok(object(usage) && typeof usage.usedSize === "number");
    return usage.usedSize;
  } finally {
    await cdp.detach();
  }
}

async function measure(page: Page, browser: Browser) {
  await page.waitForFunction(
    () => document.querySelectorAll(".entry-block").length === 542,
  );
  await page.waitForFunction(
    () => !document.querySelector(".leaflet-zoom-anim,.leaflet-cluster-anim"),
  );
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .map((animation) => animation.finished.catch(() => {})),
    ),
  );
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("HeapProfiler.collectGarbage");
  const { usedSize } = await cdp.send("Runtime.getHeapUsage");
  const { nodes, jsEventListeners } = await cdp.send("Memory.getDOMCounters");

  await cdp.send("DOM.enable");
  const { detachedNodes } = await cdp.send("DOM.getDetachedDomNodes");
  const detachedElements = detachedNodes.filter(
    (item) => item.treeNode.nodeType === 1,
  ).length;

  await cdp.detach();
  const worker = await workerHeap(browser);
  return {
    page: usedSize,
    worker,
    total: worker + usedSize,
    nodes,
    detachedElements,
    jsEventListeners,
  };
}

async function cycle(page: Page, initial: string) {
  await page.fill("#streetInput", "Römerstrasse");
  await page.fill("#streetFrom", "8");
  await page.waitForFunction(() =>
    document.querySelector("#stats")?.textContent?.startsWith("Showing 542 "),
  );
  await page.click("#fitResultsBtn");
  await page.evaluate(() => {
    window.lastRow = document.querySelector(".entry-block");
  });
  await page.locator('.pin-marker[title="542 entries"]').click();
  await page.waitForFunction(
    () =>
      !window.lastRow?.isConnected &&
      document.querySelectorAll(".entry-block").length === 542,
  );
  await page.evaluate(() => {
    delete window.lastRow;
  });
  await page.click("#clearFiltersBtn");
  await page.waitForFunction(
    (text) => document.querySelector("#stats")?.textContent === text,
    initial,
  );
}

const server = await serve();
const browser = await chromium.launch();

try {
  const page = await browser.newPage();
  await page.route("https://wmts.geo.admin.ch/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
    }),
  );
  await page.goto(server.url);
  await page.waitForFunction(() =>
    document.querySelector("#stats")?.textContent?.startsWith("Showing "),
  );
  const initial = await page.textContent("#stats");
  assert.ok(initial);

  for (let i = 0; i < 3; i++) {
    await cycle(page, initial);
  }

  const before = await measure(page, browser);

  for (let i = 0; i < 20; i++) {
    await cycle(page, initial);
  }

  const after = await measure(page, browser);
  console.table({ before, after });
  assert.ok(
    after.detachedElements <= before.detachedElements,
    "Detached element count increased",
  );
  assert.ok(
    after.nodes <= before.nodes * 1.02,
    "DOM node count increased by over 2 percent",
  );
  assert.ok(
    after.total <= before.total * 1.1,
    "Retained heap increased by over 10 percent",
  );
} finally {
  await browser.close();
  server.close();
}
