import { test, expect } from "@playwright/test";
import { mkdir } from "node:fs/promises";

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-06-01T12:00:00Z"));
  await page.context().route("https://wmts.geo.admin.ch/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="100%" height="100%" fill="#eee"/></svg>',
    }),
  );
});

async function open(page) {
  await page.goto("./");
  await expect(page.locator("#stats")).toHaveText(/Showing \d+ of \d+ entries/);
  await expect(page.locator(".pin-marker").first()).toBeVisible();
}

test("Search_Should_RestoreMarkers_If_Cleared", async ({ page }) => {
  await open(page);
  const stats = await page.locator("#stats").textContent();
  await page.locator("#titleSearch").fill("absent-example-680832");
  await expect(page.locator("#stats")).toContainText("Showing 0 ");
  await expect(page.locator("#fitResultsBtn")).toHaveAttribute("hidden", "");
  await page.locator("#clearFiltersBtn").click();
  await expect(page.locator("#stats")).toHaveText(stats);
  await expect(page.locator(".pin-marker").first()).toBeVisible();
});

test("About_Should_ReturnFocus_If_EscapePressed", async ({ page }) => {
  await open(page);
  await page.locator("#aboutBtn").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#aboutModalClose")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#aboutBtn")).toBeFocused();
});

test("Layers_Should_DisplaySelectedEdition_If_YearChanges", async ({
  page,
}) => {
  await open(page);

  for (const [mode, years] of [
    ["aerialImage", [1931, 1945, 1970, 1990, 2000, 2011]],
    [
      "digitalMap",
      [1850, 1881, 1896, 1921, 1945, 1970, 1990, 2000, 2010, 2020],
    ],
  ]) {
    await page.locator(`[data-mode=${mode}]`).click();
    await expect(page.locator(".leaflet-control-attribution")).toContainText(
      "current",
    );

    for (const [i, year] of years.entries()) {
      await page.locator("#yearSlider").fill(String(i));
      await expect(page.locator(".leaflet-control-attribution")).toContainText(
        String(year),
      );
    }
  }
});

test("Sidebar_Should_FollowResponsiveBreakpoints", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium");
  test.setTimeout(60000);
  const dir = process.env.MAP_SCREENSHOTS;

  if (dir) {
    await mkdir(dir, { recursive: true });
  }

  await open(page);

  for (const width of [1440, 933, 932, 390, 381, 380]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.locator("#sidebarToggle")).toBeVisible({
      visible: width <= 932,
    });

    if (width <= 932) {
      await page.locator("#sidebarToggle").click();
    }

    await expect(page.locator("#sidebar")).toBeInViewport();

    if (dir) {
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme });
        await page.evaluate(() =>
          Promise.all(
            document
              .getAnimations()
              .filter((a) => a.effect.getTiming().iterations !== Infinity)
              .map((a) => a.finished.catch(() => {})),
          ),
        );
        await page.screenshot({
          path: `${dir}/${width}-${colorScheme}.png`,
          animations: "disabled",
        });
      }
    }

    if (width <= 932) {
      await page.locator("#sidebarToggle").click();
    }
  }
});
