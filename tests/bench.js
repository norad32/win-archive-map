import { chromium } from "@playwright/test";
import { serve, prefix } from "./server.js";

const server = await serve();
const browser = await chromium.launch();
const samples = {};
const count = Number(process.env.BENCH_RUNS || 10);

function record(name, value) {
  (samples[name] ??= []).push(Math.round(value));
}

try {
  for (let i = 0; i < count; i++) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await session.send("Network.enable");
    await session.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 100,
      downloadThroughput: 1250000,
      uploadThroughput: 1250000,
    });
    await page.addInitScript(() => {
      const descriptor = Object.getOwnPropertyDescriptor(
        HTMLImageElement.prototype,
        "src",
      );
      Object.defineProperty(HTMLImageElement.prototype, "src", {
        ...descriptor,
        set(url) {
          descriptor.set.call(
            this,
            url.startsWith("https://wmts.geo.admin.ch/")
              ? "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>"
              : url,
          );
        },
      });
    });

    for (const kind of ["cold", "warm"]) {
      await page.goto(`http://127.0.0.1:${server.address().port}${prefix}`, {
        waitUntil: "commit",
      });
      await page.waitForFunction(
        () =>
          document.querySelector(".leaflet-map-pane") &&
          document.querySelector("#yearRangeLabels span"),
      );
      record(`${kind}Controls`, await page.evaluate(() => performance.now()));
      await page.waitForFunction(
        () =>
          document.querySelector("#stats").textContent.startsWith("Showing ") &&
          document.querySelector(".pin-marker"),
      );
      record(`${kind}Markers`, await page.evaluate(() => performance.now()));
    }

    const times = await page.evaluate(async () => {
      window.longTasks = [];
      new PerformanceObserver((list) => {
        window.longTasks.push(
          ...list.getEntries().map((task) => task.duration),
        );
      }).observe({ type: "longtask" });
      const results = [];
      const stats = document.querySelector("#stats");
      const frame = () =>
        new Promise((resolve) => requestAnimationFrame(resolve));

      const change = async (name, action) => {
        const previous = stats.textContent;
        const start = performance.now();
        action();

        while (stats.textContent === previous) {
          if (performance.now() - start > 15000) {
            throw Error(`No response for ${name}`);
          }

          await frame();
        }

        await frame();
        results.push([name, performance.now() - start]);
      };

      function input(id, value, event = "input") {
        const el = document.getElementById(id);
        el.value = value;
        el.dispatchEvent(new Event(event, { bubbles: true }));
      }

      const clear = () => document.getElementById("clearFiltersBtn").click();

      for (let i = 0; i < 3; i++) {
        await change("title", () => input("titleSearch", "Mörsburg"));
        await change("clear", clear);
        await change("year", () => input("yearFrom", "1900"));
        await change("clear", clear);
        await change("area", () =>
          input("districtSelect", "Winterthur-Stadt", "change"),
        );
        await change("clear", clear);
      }

      await change("museum", () => {
        input("streetInput", "Museumstrasse", "change");
        input("streetFrom", "52");
      });
      document.getElementById("fitResultsBtn").click();
      return results;
    });

    for (const item of times) {
      record(...item);
    }

    await page.waitForSelector(".pin-marker[title]");
    const details = await page.evaluate(async () => {
      const start = performance.now();
      document.querySelector(".pin-marker[title]").click();

      while (!document.querySelector(".entry-block")) {
        if (performance.now() - start > 20000) {
          throw Error("Missing detail rows");
        }

        await new Promise((resolve) => requestAnimationFrame(resolve));
      }

      const first = performance.now() - start;
      const expected = Number.parseInt(
        document.querySelector(".pin-marker[title]").title,
        10,
      );

      while (
        document.querySelectorAll(".entry-block").length !== expected ||
        !document.querySelector(".glossary-matches")
      ) {
        if (performance.now() - start > 30000) {
          throw Error("Incomplete detail rows");
        }

        await new Promise((resolve) => requestAnimationFrame(resolve));
      }

      return {
        first,
        total: performance.now() - start,
        longest: Math.max(0, ...window.longTasks),
      };
    });
    record("firstRow", details.first);
    record("allRows", details.total);
    record("longestTask", details.longest);
    await page.close();
  }

  console.log(browser.version());

  for (const [name, values] of Object.entries(samples)) {
    const sorted = values.toSorted((a, b) => a - b);
    console.log(
      name,
      values.length,
      "samples in ms",
      ...["75", "95"].map(
        (p) => `p${p}=${sorted[Math.ceil((p / 100) * sorted.length) - 1]}`,
      ),
    );
  }
} finally {
  server.close();
  await browser.close();
}
