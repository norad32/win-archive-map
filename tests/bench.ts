import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { serve } from "./server.ts";

declare global {
  interface Window {
    boundariesReady: number;
    phase: string;
    longTasks: number[];
    queryTiming?: { roundTrip: number; received: number; render: number };
  }
}

const bytesPerSecond = 1_250_000;
const latencyMs = 100;
const transfers: { size: number; elapsed: number }[] = [];
const server = await serve(0, {
  bytesPerSecond,
  latencyMs,
  transferred(path, size, elapsed) {
    if (path.endsWith("/archive.json")) {
      transfers.push({ size, elapsed });
    }
  },
});
const browser = await chromium.launch();
const samples: Record<string, number[]> = {};
const count = Number(process.env.BENCH_RUNS || 10);

function record(name: string, value: number) {
  (samples[name] ??= []).push(Math.round(value));
}

try {
  for (let i = 0; i < count; i++) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });

    if (process.env.BENCH_TRACE) {
      page.on("console", (message) => console.log(message.text()));
    }

    const session = await page.context().newCDPSession(page);
    await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.addInitScript(() => {
      window.MessageChannel = class extends MessageChannel {
        constructor() {
          super();
          const start = performance.now();
          this.port1.addEventListener(
            "message",
            ({ data }: MessageEvent<{ counts?: Uint32Array }>) => {
              if (data.counts instanceof Uint32Array) {
                const received = performance.now();
                window.queryTiming = {
                  roundTrip: received - start,
                  received,
                  render: 0,
                };
              }
            },
            { once: true },
          );
        }
      };

      document.addEventListener("DOMContentLoaded", () => {
        const stats = document.getElementById("stats");

        if (stats) {
          new MutationObserver(() => {
            const timing = window.queryTiming;

            if (timing) {
              timing.render = performance.now() - timing.received;
            }
          }).observe(stats, { childList: true });
        }
      });

      const boundaries = new MutationObserver(() => {
        if (
          document.querySelector(
            '.leaflet-overlay-pane path[stroke-width="5"]',
          ) &&
          document.querySelector('.leaflet-overlay-pane path[stroke-width="3"]')
        ) {
          window.boundariesReady = performance.now();
          boundaries.disconnect();
        }
      });
      boundaries.observe(document, { subtree: true, childList: true });

      const descriptor = Object.getOwnPropertyDescriptor(
        HTMLImageElement.prototype,
        "src",
      );
      Object.defineProperty(HTMLImageElement.prototype, "src", {
        ...descriptor,
        set(url: string) {
          if (!descriptor?.set) {
            throw new Error("Missing image setter");
          }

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
      await page.goto(server.url, {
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
          document
            .querySelector("#stats")
            ?.textContent?.startsWith("Showing ") &&
          document.querySelector(".pin-marker"),
      );
      record(`${kind}Markers`, await page.evaluate(() => performance.now()));
      const timing = await page.evaluate(() => window.queryTiming);
      assert.ok(timing?.render, "Missing worker or marker timings");
      record(`${kind}WorkerRoundTrip`, timing.roundTrip);
      record(`${kind}Render`, timing.render);

      if (kind === "cold") {
        const transfer = transfers[i];
        assert.ok(
          transfer &&
            transfer.elapsed >=
              latencyMs + (transfer.size * 1000) / bytesPerSecond - 2,
          "Archive bypassed network limit",
        );
        record("archiveTransfer", transfer.elapsed);
      }

      assert.equal(
        transfers.length,
        i + 1,
        "Expected one archive transfer per cold/warm pair",
      );
      await page.waitForFunction(() => window.boundariesReady);
      record(
        `${kind}Boundaries`,
        await page.evaluate(() => window.boundariesReady),
      );
    }

    if (process.env.BENCH_TRACE) {
      await page.evaluate(() => {
        new PerformanceObserver((list) => {
          for (const frame of list.getEntries()) {
            if (
              frame.duration >= 80 &&
              "renderStart" in frame &&
              typeof frame.renderStart === "number" &&
              "scripts" in frame &&
              Array.isArray(frame.scripts)
            ) {
              console.log(
                JSON.stringify({
                  phase: window.phase,
                  ms: Math.round(frame.duration),
                  render: Math.round(
                    frame.startTime + frame.duration - frame.renderStart,
                  ),
                  scripts: frame.scripts.map(
                    (s: {
                      invoker: string;
                      duration: number;
                      forcedStyleAndLayoutDuration: number;
                    }) => [
                      s.invoker,
                      Math.round(s.duration),
                      Math.round(s.forcedStyleAndLayoutDuration),
                    ],
                  ),
                }),
              );
            }
          }
        }).observe({ type: "long-animation-frame" });
      });
    }

    const times = await page.evaluate(async () => {
      window.longTasks = [];
      new PerformanceObserver((list) => {
        window.longTasks.push(
          ...list.getEntries().map((task) => task.duration),
        );
      }).observe({ type: "longtask" });
      const results: [string, number][] = [];
      const stats = document.querySelector("#stats");

      if (!stats) {
        throw new Error("Missing stats");
      }

      const frame = () =>
        new Promise((resolve) => requestAnimationFrame(resolve));

      const change = async (
        name: string,
        action: () => void,
        expected?: string,
      ) => {
        window.phase = name;
        const previous = stats.textContent;
        const start = performance.now();
        action();

        while (
          expected
            ? !stats.textContent?.startsWith(expected)
            : stats.textContent === previous
        ) {
          if (performance.now() - start > 15000) {
            throw Error(`No response for ${name}`);
          }

          await frame();
        }

        await frame();
        results.push([name, performance.now() - start]);
        const timing = window.queryTiming;

        if (!timing?.render || timing.received < start) {
          throw Error(`Missing worker or render timing for ${name}`);
        }

        results.push(
          [`${name}WorkerRoundTrip`, timing.roundTrip],
          [`${name}Render`, timing.render],
        );
      };

      function input(id: string, value: string, event = "input") {
        const el = document.getElementById(id);

        if (!(
          el instanceof HTMLInputElement || el instanceof HTMLSelectElement
        )) {
          throw new Error(`Missing control ${id}`);
        }

        el.value = value;
        el.dispatchEvent(new Event(event, { bubbles: true }));
      }

      const clear = () => document.getElementById("clearFiltersBtn")?.click();

      for (let i = 0; i < 3; i++) {
        for (const value of ["a", "al", "alt", "alte"]) {
          await change(`broad:${value}`, () => input("titleSearch", value));
        }

        await change("resetBroad", clear);

        for (const value of ["a", "al", "alt"]) {
          input("titleSearch", value);
          await new Promise((resolve) => setTimeout(resolve, 60));
        }

        await change(
          "rapid",
          () => input("titleSearch", "alte"),
          "Showing 2482 ",
        );
        await change("resetRapid", clear);
        await change("title", () => input("titleSearch", "Mörsburg"));
        await change("clear", clear);
        await change("year", () => {
          input("yearFrom", "1900");
          input("yearTo", "1900");
        });
        await change("clear", clear);
        await change("area", () =>
          input("districtSelect", "Winterthur-Stadt", "change"),
        );
        await change("clear", () => {
          const start = performance.now();
          clear();
          results.push(["clearAreaSync", performance.now() - start]);
        });
      }

      await change("museum", () => {
        input("streetInput", "Museumstrasse", "change");
        input("streetFrom", "52");
      });
      document.getElementById("fitResultsBtn")?.click();
      return results;
    });

    for (const item of times) {
      record(...item);
    }

    await page.locator('.pin-marker[title="1171 entries"]').waitFor();
    const details = await page.evaluate(async () => {
      window.phase = "details";
      const start = performance.now();
      document
        .querySelector<HTMLElement>('.pin-marker[title="1171 entries"]')
        ?.click();

      while (!document.querySelector(".entry-block")) {
        if (performance.now() - start > 20000) {
          throw Error("Missing detail rows");
        }

        await new Promise((resolve) => requestAnimationFrame(resolve));
      }

      const first = performance.now() - start;

      while (
        document.querySelectorAll(".entry-block").length !== 25 ||
        document.querySelector("#entryCount")?.textContent !== "1171" ||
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
    record("firstPageWithGlossary", details.total);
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
      ...[75, 95].map(
        (p) => `p${p}=${sorted[Math.ceil((p / 100) * sorted.length) - 1]}`,
      ),
    );
  }
} finally {
  server.close();
  await browser.close();
}
