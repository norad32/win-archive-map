import { test, expect, type Page } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";

declare global {
  interface Window {
    writeLink(value: string): Promise<void>;
    reportViolation(directive: string): Promise<void>;
  }
}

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

async function open(page: Page) {
  await page.goto("./");
  await expect(page.locator("#stats")).toHaveText(
    /Showing [\d,]+ of [\d,]+ entr(?:y|ies)/,
    { timeout: 12000 },
  );
  await expect(page.locator(".pin-marker").first()).toBeVisible();
}

test("Mount_Should_OwnOneMap_If_Remounted", async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const script = document.querySelector<HTMLScriptElement>(
      'script[type="module"]',
    );

    if (!script) {
      throw new Error("Missing application module");
    }

    const app: unknown = await import(script.src);

    function callable(value: unknown): value is () => void {
      return typeof value === "function";
    }

    if (
      !app ||
      typeof app !== "object" ||
      !("dispose" in app) ||
      !callable(app.dispose) ||
      !("mount" in app) ||
      !callable(app.mount)
    ) {
      throw new Error("Missing application lifecycle functions");
    }

    app.dispose();
    app.mount();
  });
  await expect(page.locator(".pin-marker").first()).toBeVisible();
  await expect(page.locator(".leaflet-map-pane")).toHaveCount(1);
});

test("Mount_Should_RespondOnce_If_RestoredFromHistory", async ({ page }) => {
  await open(page);
  await page.goto("about:blank");
  await page.goBack();
  await page.locator("#titleSearch").fill("Mörsburg");
  await expect(page.locator("#stats")).toContainText("Showing 207 ");
  await expect(page.locator(".leaflet-map-pane")).toHaveCount(1);
});

test("Search_Should_ApplyEarlyInput_If_ArchiveIsPending", async ({
  page,
  context,
}) => {
  const delay = Promise.withResolvers<void>();
  await context.route("**/data/archive.json", async (route) => {
    await delay.promise;
    await route.fulfill({
      json: [
        { id: "1", signature: "A", title: "Park", loc: null },
        { id: "2", signature: "B", title: "Museum", loc: "museumstrasse_52" },
      ],
    });
  });

  try {
    await page.goto("./", { waitUntil: "domcontentloaded" });
    await page.locator("#titleSearch").fill("park");
  } finally {
    delay.resolve();
  }

  await expect(page.locator("#stats")).toHaveText("Showing 0 of 1 entry");
  await expect(page.locator("#coverage")).toContainText(
    "1 without coordinates",
  );
  await expect(page.locator(".pin-marker")).toHaveCount(0);
  await page.locator("#detailsBtn").click();
  await expect(page.locator("#detailsHint")).toContainText("no coordinates");
});

test("Details_Should_KeepLatestSelection_If_GlossaryArrivesLate", async ({
  page,
  context,
}) => {
  const delay = Promise.withResolvers<void>();
  const rows = [
    { id: "1", signature: "A", title: "First", loc: "a" },
    { id: "2", signature: "B", title: "Second", loc: "b" },
    { id: "3", signature: "C", title: "Third", loc: "b" },
  ];
  await context.route("**/data/archive.json", (route) =>
    route.fulfill({ json: rows }),
  );
  await context.route("**/data/addresses.geojson", (route) =>
    route.fulfill({
      json: {
        features: ["a", "b"].map((id, i) => ({
          properties: { id },
          geometry: { type: "Point", coordinates: [8.71 + i * 0.03, 47.5] },
        })),
      },
    }),
  );
  await context.route("**/data/glossary.json", async (route) => {
    await delay.promise;
    await route.fulfill({
      json: rows.map((row) => ({
        ...row,
        url: `https://www.winterthur-glossar.ch/${row.id}`,
      })),
    });
  });
  await open(page);

  try {
    await page.locator('.pin-marker[title="1 entries"]').dispatchEvent("click");
    await expect(page.locator(".entry-block h3")).toHaveText("First");
    await page.locator('.pin-marker[title="2 entries"]').dispatchEvent("click");
    await expect(page.locator(".entry-block h3")).toHaveText([
      "Second",
      "Third",
    ]);
  } finally {
    delay.resolve();
  }

  await expect(page.locator(".glossary-matches a")).toHaveText([
    "Second",
    "Third",
  ]);
  await expect(page.locator(".related-list summary")).toHaveText([
    "Winterthur-Glossar (2)",
    "Nearby locations (1)",
  ]);
});

test("Details_Should_PageRecords_If_GlossaryIsDelayed", async ({
  page,
  context,
}) => {
  const delay = Promise.withResolvers<void>();
  await context.route("**/data/glossary.json", async (route) => {
    await delay.promise;
    await route.fulfill({
      path: "dist/data/glossary.json",
      contentType: "application/json",
    });
  });
  await open(page);
  await page.locator("#streetInput").fill("Museumstrasse");
  await page.locator("#streetFrom").fill("52");
  await expect(page.locator("#stats")).toContainText("Showing 1,171 ");
  await page.locator("#fitResultsBtn").click();
  await page.locator('.pin-marker[title="1171 entries"]').click();
  const titles = page.locator(".entry-block h3");

  try {
    await expect(titles.first()).toHaveText(
      "Kunstmuseum, Ansicht von Südosten",
    );
    await expect(titles).toHaveCount(25);
  } finally {
    delay.resolve();
  }

  await expect(page.locator(".glossary-matches")).toBeVisible({
    timeout: 12000,
  });
  const blocks = page.locator(".entry-block");
  await expect(page.locator(".entry-block:visible")).toHaveCount(25);
  await expect(page.locator(".entry-block table")).toHaveCount(0);
  await blocks.first().locator("summary").click();
  await expect(blocks.first().locator("a").last()).toHaveAttribute(
    "href",
    /^https:\/\/github\.com\/norad32\/win-archive-map\/issues\/new\?/,
  );
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByLabel("Record page")).toHaveValue("1");
  await blocks.nth(4).locator("summary").focus();
  await page.keyboard.press("Tab");
  const next = blocks.nth(5).locator("summary");
  await expect(next).toBeFocused();
  await expect(next).toBeInViewport();
  await page.getByLabel("Record page").selectOption("46");
  await expect(titles.last()).toHaveText(
    "Kunst Museum Winterthur beim Stadthaus, Ausstellung Verena Loewensberg, Vernissage",
  );
  await blocks.last().locator("summary").click();
  const lastLinks = blocks.last().locator("a");
  await expect(lastLinks.last()).toBeVisible();
  const report = new URL(
    await lastLinks.last().evaluate((link: HTMLAnchorElement) => link.href),
  );
  expect(report.searchParams.get("body")).toContain(
    "Location ID: museumstrasse\\_52",
  );
  await lastLinks.first().focus();
  await page.keyboard.press("Tab");
  await expect(lastLinks.nth(1)).toBeFocused();
  await expect(lastLinks.nth(1)).toBeInViewport();
});

test("Details_Should_NavigateMatchingLocations_If_MultiplePinsMatch", async ({
  page,
  context,
}) => {
  await context.route("**/data/addresses.geojson", (route) =>
    route.fulfill({
      json: {
        features: ["museumstrasse_52", "obertor_30"].map((id, i) => ({
          properties: { id },
          geometry: { type: "Point", coordinates: [8.71 + i * 0.03, 47.5] },
        })),
      },
    }),
  );
  await context.route("**/data/archive.json", (route) =>
    route.fulfill({
      json: [
        { id: "1", signature: "A", title: "First", loc: "museumstrasse_52" },
        { id: "2", signature: "B", title: "Second", loc: "obertor_30" },
      ],
    }),
  );
  await open(page);
  await page.locator(".pin-marker").first().click();
  const title = page.locator(".entry-block h3");
  const first = await title.innerText();
  const next = page.getByRole("button", { name: "Next location" });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(title).not.toHaveText(first);
  await expect(next).toBeFocused();
  await page.getByRole("button", { name: "Previous location" }).click();
  await expect(title).toHaveText(first);
});

test("Details_Should_ClearSelection_If_FiltersChange", async ({ page }) => {
  await open(page);
  await page.locator("#streetInput").fill("Museumstrasse");
  await page.locator("#streetFrom").fill("52");
  await expect(page.locator("#stats")).toContainText("Showing 1,171 ");
  await page.locator("#fitResultsBtn").click();
  await page.locator('.pin-marker[title="1171 entries"]').click();
  await expect(page.locator("#entryCount")).toHaveText("1,171");
  await page.locator("#filtersBtn").click();
  await page.locator("#titleSearch").fill("absent-example-680832");
  await expect(page.locator("#emptyResults")).toBeVisible();
  await expect(page.locator("#filterHint")).toContainText("house number");
  await expect(page.locator("#entryCount")).toBeEmpty();
  await expect(page.locator("#filterCount")).toHaveText("3");
  await page.locator("#detailsBtn").click();
  await expect(page.locator("#details .placeholder")).toBeVisible();
  await expect(page.locator(".entry-block")).toHaveCount(0);
});

test("Search_Should_KeepLastResult_If_InputChangesRapidly", async ({
  page,
}) => {
  await open(page);
  const title = page.locator("#titleSearch");
  await title.fill("a");
  await title.fill("museum");
  await page.locator("#clearFiltersBtn").click();
  await title.fill("Mörsburg");
  await expect(page.locator("#stats")).toContainText("Showing 207 ");
});

function markerLayout(page: Page) {
  return page
    .locator(".pin-marker")
    .evaluateAll((markers) =>
      markers.map((marker) => [
        marker.style.transform,
        marker.getAttribute("title") ||
          marker.querySelector("title")?.textContent,
      ]),
    );
}

test("Search_Should_PreserveClusterLayout_If_BroadSearchIsRefinedAndRestored", async ({
  page,
}) => {
  await open(page);
  const title = page.locator("#titleSearch");
  await title.fill("a");
  await expect(page.locator("#stats")).toContainText("Showing 39,532 ");
  const broad = await markerLayout(page);
  await title.fill("al");
  await expect(page.locator("#stats")).toContainText("Showing 11,853 ");
  await title.fill("a");
  await expect(page.locator("#stats")).toContainText("Showing 39,532 ");
  expect(await markerLayout(page)).toEqual(broad);
});

test("Search_Should_AllowTabNavigation_If_BroadSearchCompletes", async ({
  page,
}) => {
  await open(page);
  await page.locator("#titleSearch").fill("a");
  await expect(page.locator("#stats")).toContainText("Showing 39,532 ");
  const pins = page.locator(".pin-marker");
  await expect(page.locator('.pin-marker[tabindex="0"]')).toHaveCount(1);
  await pins.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(pins.nth(1)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator(".pin-marker:focus")).toHaveCount(0);
});

test("Boundaries_Should_ToggleVisibility_If_DistrictSelected", async ({
  page,
}) => {
  await open(page);
  await page.locator("#districtSelect").selectOption("Winterthur-Stadt");
  const outline = page.locator(".district-outline:visible");
  await expect(outline).toHaveCSS("stroke-width", "3px");
  const button = page.locator("#boundariesBtn");
  await button.click();
  await expect(outline).toHaveCount(0);
  await button.click();
  await expect(outline).toBeVisible();
});

test("Details_Should_IgnoreUntrustedLinks_If_MetadataContainsMarkup", async ({
  context,
  page,
}) => {
  const title = "<img src=x onerror=alert(1)>";
  await context.route("**/data/archive.json", (route) =>
    route.fulfill({
      json: [
        {
          id: "1",
          signature: "A",
          title,
          loc: "museumstrasse_52",
        },
      ],
    }),
  );
  await context.route("**/data/glossary.json", (route) =>
    route.fulfill({
      json: [
        {
          title,
          loc: ["museumstrasse_52"],
          url: "javascript:alert(1)",
        },
      ],
    }),
  );
  await open(page);
  await page.locator(".pin-marker").first().click();
  await expect(page.locator(".entry-block h3")).toHaveText(title);
  await expect(
    page.locator("#details img, #details a[href^='javascript:']"),
  ).toHaveCount(0);
});

test("Load_Should_ShowMarkers_If_BoundariesArePending", async ({
  page,
  context,
}) => {
  const delay = Promise.withResolvers<void>();
  await context.route("**/data/*hoods.geojson", async (route) => {
    await delay.promise;
    await route.continue();
  });

  try {
    await open(page);
  } finally {
    delay.resolve();
  }
});

test("Load_Should_UseLocalSearch_If_WorkersAreBlocked", async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = new Proxy(window.Worker, {
      construct() {
        throw new Error("Disabled");
      },
    });
  });
  await open(page);
  await page.locator("#titleSearch").fill("Mörsburg");
  await expect(page.locator("#stats")).toContainText("Showing 207 ");
});

test("Load_Should_ShowError_If_ArchiveIsMalformed", async ({
  page,
  context,
}) => {
  await context.route("**/data/archive.json", (route) =>
    route.fulfill({ json: {} }),
  );
  await page.goto("./");
  await expect(page.getByRole("alert")).toContainText("Error loading data");
});

test("Search_Should_KeepInputLocal", async ({ page, context, baseURL }) => {
  const secret = "private-search-277139";
  const observations: string[] = [];
  const datasets: string[] = [];

  if (!baseURL) {
    throw new Error("Missing test URL");
  }

  const origin = new URL(baseURL).origin;
  const external: [URL, Record<string, string>][] = [];
  const violations: string[] = [];
  page.on("console", (message) => observations.push(message.text()));
  await page.exposeFunction("reportViolation", (directive: string) => {
    violations.push(directive);
  });
  await page.addInitScript(() => {
    window.addEventListener(
      "securitypolicyviolation",
      (event) => void window.reportViolation(event.effectiveDirective),
    );
  });

  context.on("request", (request) => {
    observations.push(request.url(), request.postData() || "");
    const url = new URL(request.url());

    if (url.origin !== origin) {
      external.push([url, request.headers()]);
    } else if (url.pathname.includes("/data/")) {
      datasets.push(url.pathname.slice(url.pathname.lastIndexOf("/") + 1));
    }
  });

  await open(page);
  await page.locator("#titleSearch").fill(secret);
  await expect(page.locator("#stats")).toContainText("Showing 0 ");
  observations.push(
    await page.evaluate(() =>
      JSON.stringify([
        location.href,
        localStorage,
        sessionStorage,
        document.cookie,
      ]),
    ),
  );
  expect(observations.join(" ")).not.toContain(secret);
  expect(page.workers()).toHaveLength(1);
  expect(datasets.sort()).toEqual([
    "addresses.geojson",
    "archive.json",
    "districts.geojson",
    "locations.geojson",
    "neighbourhoods.geojson",
    "streets.json",
  ]);
  expect(violations).toEqual([]);
  expect(external.length).toBeGreaterThan(0);

  for (const [url, headers] of external) {
    expect(url.origin).toBe("https://wmts.geo.admin.ch");
    expect(url.pathname).toMatch(
      /^\/1\.0\.0\/ch\.swisstopo\.[\w.-]+\/default\/current\/3857\/\d+\/\d+\/\d+\.jpeg$/,
    );
    expect(headers.referer).toBeUndefined();
    expect(headers.cookie).toBeUndefined();
  }
});

test("Discovery_Should_RespectFilters", async ({ page }) => {
  await open(page);
  await page.locator("#streetInput").fill("Museumstrasse");
  await page.locator("#streetFrom").fill("52");
  await expect(page.locator("#stats")).toContainText("Showing 1,171 ");
  await page.locator("#surprise").click();
  await expect(page.locator(".location-heading h2")).toHaveText(
    "Museumstrasse 52",
  );
  await expect(page.locator(".nearby")).toHaveCount(0);
});

test("Discovery_Should_OpenNearbyLocation", async ({ page }) => {
  await open(page);
  await page.locator("#surprise").click();
  const heading = page.locator(".location-heading h2");
  const first = await heading.innerText();
  const nearby = page.locator(".nearby");
  await expect(nearby.locator("summary")).toHaveText("Nearby locations (5)");
  await nearby.locator("summary").click();
  await expect(nearby.getByRole("listitem")).toHaveCount(5);
  await expect(nearby.locator("li span").first()).toHaveText(
    /^ \([\d.]+ k?m\)$/,
  );
  await nearby.getByRole("button").first().click();
  await expect(heading).not.toHaveText(first);
});

test("Metadata_Should_FilterByYearAndCopyAddress", async ({
  page,
  context,
}) => {
  await context.route("**/data/archive.json", (route) =>
    route.fulfill({
      json: [
        {
          id: "1",
          signature: "A",
          title: "Museum",
          year: "1920–1925",
          loc: "museumstrasse_52",
        },
      ],
    }),
  );
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: (text: string) => {
          document.body.dataset.copied = text;
        },
      },
    });
  });
  await open(page);
  await page.locator("#surprise").click();
  await page
    .locator(".location-address")
    .getByRole("button", { name: "Copy address" })
    .click();
  await expect(page.locator(".location-heading [role=status]")).toHaveText(
    "Address copied",
  );
  await expect(page.locator("body")).toHaveAttribute(
    "data-copied",
    "Museumstrasse 52",
  );
  await page.locator('[data-filter="year"]').click();
  await expect(page.locator("#yearFrom")).toHaveValue("1920");
  await expect(page.locator("#yearTo")).toHaveValue("1925");
});

test("MapTools_Should_NavigateHistoryAndToggleLayers", async ({ page }) => {
  await open(page);
  await expect(page.locator(".leaflet-control-scale")).toBeVisible();
  await page.keyboard.press("m");
  await expect(page.locator(".pin-marker:visible")).toHaveCount(0);
  await page.keyboard.press("m");
  await page.locator(".leaflet-control-zoom-in").click();
  await expect(page.locator("#mapBack")).toBeEnabled();
  await page.keyboard.press("[");
  await expect(page.locator("#mapForward")).toBeEnabled();
  await page.keyboard.press("]");
  await expect(page.locator("#mapForward")).toBeDisabled();
  await page.keyboard.press("r");
  await expect(page.locator("#mapBack")).toBeEnabled();
  await page.locator("#yearSlider").fill("4");
  await page.keyboard.down("t");
  await expect(page.locator("#edition")).toHaveText("Today");
  await page.keyboard.up("t");
  await expect(page.locator("#edition")).toHaveText("1945");
});

test("Share_Should_RestoreViewAndFilters_If_LinkOpened", async ({
  page,
  context,
}) => {
  const writes: string[] = [];
  await page.exposeFunction("writeLink", (value: string) => writes.push(value));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: (value: string) => window.writeLink(value) },
    });
  });
  await open(page);
  await page.locator("#districtSelect").selectOption("Winterthur-Stadt");
  await page.locator("#neighbourhoodSelect").selectOption("Altstadt");
  await page.locator("#streetInput").fill("Obertor");
  await page.locator("#streetFrom").fill("30");
  await page.locator("#yearFrom").fill("1800");
  await page.locator("#titleSearch").fill("Obertor");
  await expect(page.locator("#stats")).toContainText("Showing 17 ");
  await page.locator("#fitResultsBtn").click();
  await page.locator('[data-mode="aerialImage"]').click();
  await page.locator("#yearSlider").fill("2");
  await page.locator("#boundariesBtn").click();
  await page.locator("#shareBtn").click();
  const url = await page.locator("#shareLink").inputValue();
  expect(new URL(url).search).toBe("");
  expect(new URL(page.url()).hash).toBe("");
  await page.locator("#copyLink").click();
  await expect(page.locator("#shareStatus")).toHaveText("Link copied");
  expect(writes).toEqual([url]);
  const restored = await context.newPage();
  await restored.goto(url);
  await expect(restored.locator("#stats")).toHaveText(
    await page.locator("#stats").innerText(),
  );
  await expect(restored.locator("#edition")).toHaveText("1970");
  await expect(restored.locator("#boundariesBtn")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(restored.locator("#neighbourhoodSelect")).toHaveValue(
    "Altstadt",
  );
  await restored.locator("#shareBtn").click();
  await expect(restored.locator("#shareLink")).toHaveValue(url);
});

test("Share_Should_IgnoreOutOfBoundsView_If_LinkInvalid", async ({ page }) => {
  await page.goto(
    "./#view=90,0,99&mode=aerialImage&edition=1945&titleSearch=bad",
  );
  await expect(page.locator("#edition")).toHaveText("Today");
  await expect(page.locator("#titleSearch")).toBeEmpty();
});

test("Copy_Should_RespectClipboardDenial", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: () =>
          Promise.reject(new DOMException("Denied", "NotAllowedError")),
      },
    });
  });
  await open(page);
  await page
    .locator("#map")
    .click({ button: "right", position: { x: 250, y: 250 }, force: true });
  await page.locator(".coord-popup-copy").click();
  await expect(page.locator(".coord-popup-copy")).toHaveText("Copy failed");
});

test("Clear_Should_RestoreVisibleDistricts_If_MapHasNotMoved", async ({
  page,
}) => {
  await open(page);
  const outlines = page.locator(
    ".leaflet-overlay-pane .district-outline:visible",
  );
  await expect(outlines.first()).toBeVisible();
  const count = await outlines.count();
  expect(count).toBeGreaterThan(1);
  await page.locator("#districtSelect").selectOption("Winterthur-Stadt");
  await expect(outlines).toHaveCount(1);
  await page.locator("#clearFiltersBtn").click();
  await expect(outlines).toHaveCount(count);
});

test("Clear_Should_RestoreDistricts_If_MapMovedWhileFiltered", async ({
  page,
}) => {
  await open(page);
  await page.locator("#districtSelect").selectOption("Winterthur-Stadt");
  await expect(page.locator("#stats")).toContainText("Showing 22,693 ");
  await page.locator("#fitResultsBtn").click();
  await expect(page.locator(".boundary-hidden")).toHaveCount(0);
  await page.locator("#clearFiltersBtn").click();
  await expect(
    page.locator(".leaflet-overlay-pane .district-outline:visible").nth(1),
  ).toBeVisible();
});

test("Clear_Should_KeepNeighbourhoodOptions_If_DistrictUnchanged", async ({
  page,
}) => {
  await open(page);
  await page.locator("#neighbourhoodSelect").selectOption("Altstadt");
  const retained = await page.evaluate(() => {
    const option = document.querySelector<HTMLSelectElement>(
      "#neighbourhoodSelect",
    )?.selectedOptions[0];
    const clear = document.getElementById("clearFiltersBtn");

    if (!clear || !option) {
      throw new Error("Missing filter controls");
    }

    clear.click();
    return option.isConnected;
  });
  expect(retained).toBe(true);
});

test("Search_Should_ShowLocatedRecords_If_Obertor30Selected", async ({
  page,
}) => {
  await open(page);
  await page.locator("#streetInput").fill("Obertor");
  await page.locator("#streetFrom").fill("30");
  await expect(page.locator("#stats")).toContainText("Showing 17 ");
  await page.locator("#fitResultsBtn").click();
  await page.locator(".pin-marker").filter({ hasText: "35 entries" }).click();
  await page.locator('.pin-marker[title="17 entries"]').click();
  await expect(page.locator(".entry-block")).toHaveCount(17);
});

test("Filters_Should_ApplyDecadeAndClearOneBound", async ({ page }) => {
  await open(page);
  await page.locator("#byDecade").click();
  const bar = page.locator('[data-years="1920-1929"]');
  const text = await bar.innerText();
  await bar.click();
  await expect(page.locator("#yearFrom")).toHaveValue("1920");
  await expect(page.locator("#yearTo")).toHaveValue("1929");
  await expect(page.locator("#stats")).toContainText(
    `Showing ${text.slice(9).trim()} `,
  );
  await page.getByRole("button", { name: /Clear From photo year/ }).click();
  await expect(page.locator("#yearFrom")).toBeEmpty();
  await expect(page.locator("#yearTo")).toHaveValue("1929");
});

test("Filters_Should_CompleteStreetName_If_UmlautOmitted", async ({ page }) => {
  await open(page);
  const street = page.locator("#streetInput");
  await street.fill("Romerstr");
  await expect(page.locator("#streetMatches")).toContainText("Römerstrasse");
  await street.press("ArrowDown");
  await street.press("Enter");
  await expect(street).toHaveValue("Römerstrasse");
});

test("Zoom_Should_WaitForLatestSearch_If_FilterChanges", async ({ page }) => {
  await open(page);
  await page.locator("#streetInput").fill("Museums");
  await expect(page.locator("#stats")).toContainText("Showing 0 ");
  await page.evaluate(() => {
    const street = document.querySelector<HTMLInputElement>("#streetInput")!;
    const fit = document.querySelector<HTMLButtonElement>("#fitResultsBtn");
    street.value = "Museumstrasse";
    street.dispatchEvent(new Event("input", { bubbles: true }));

    if (fit && !fit.hidden) {
      fit.click();
    }
  });
  await expect(page.locator("#stats")).toHaveText(
    "Showing 1,598 of 40,955 entries",
  );
  await expect(
    page.locator('.pin-marker[title="1171 entries"]'),
  ).toBeInViewport();
});

test("Search_Should_RestoreMarkers_If_Cleared", async ({ page }) => {
  await open(page);
  const stats = await page.locator("#stats").innerText();
  const initial = await markerLayout(page);
  await page.locator("#titleSearch").fill("absent-example-680832");
  await expect(page.locator("#stats")).toContainText("Showing 0 ");
  await expect(page.locator("#fitResultsBtn")).toHaveAttribute("hidden", "");
  await page.locator("#clearFiltersBtn").click();
  await expect(page.locator("#stats")).toHaveText(stats);
  await expect(page.locator(".pin-marker").first()).toBeVisible();
  expect((await markerLayout(page)).sort()).toEqual(initial.sort());
});

test("About_Should_FitWithoutScrolling_If_ViewportIsWide", async ({ page }) => {
  await open(page);
  await page.locator("#aboutBtn").click();
  const modal = page.locator("#aboutModal");

  for (const [width, height] of [
    [1280, 720],
    [1440, 900],
    [1024, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    expect(
      await modal.evaluate(
        (el) =>
          el.scrollWidth === el.clientWidth &&
          el.scrollHeight === el.clientHeight,
      ),
      `${width}×${height}`,
    ).toBe(true);
  }
});

test("About_Should_KeepContentReachable_If_ViewportIsNarrow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page);
  await page.locator("#aboutBtn").click();
  const last = page.locator("#aboutModal a").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  await expect(page.locator("#aboutModalClose")).toBeInViewport();
});

test("Privacy_Should_ReturnToAbout_If_EscapePressed", async ({ page }) => {
  await open(page);
  const url = page.url();
  await page.locator("#aboutBtn").click();
  const link = page.getByRole("link", { name: "Read the privacy notice" });
  await link.click();
  const privacy = page.getByRole("dialog", { name: "Privacy notice" });
  await expect(privacy).toBeVisible();
  await expect(page.locator("#privacyModalClose")).toBeFocused();
  await expect(page).toHaveURL(url);
  await page.keyboard.press("Escape");
  await expect(privacy).toBeHidden();
  await expect(link).toBeFocused();
});

test("Privacy_Should_KeepCloseButtonVisible_If_ReadingOnMobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await open(page);
  await page.locator("#aboutBtn").click();
  await page.locator("#privacyLink").click();
  const modal = page.locator("#privacyModal");
  await modal.locator("a").last().scrollIntoViewIfNeeded();
  expect(await modal.evaluate((el) => el.scrollWidth === el.clientWidth)).toBe(
    true,
  );
  await expect(page.locator("#privacyModalClose")).toBeInViewport();
  await page.locator("#privacyModalClose").click();
  await expect(page.locator("#privacyLink")).toBeInViewport();
});

test("About_Should_ReturnFocus_If_EscapePressed", async ({ page }) => {
  await open(page);
  await page.locator("#aboutBtn").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#aboutModalClose")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#aboutBtn")).toBeFocused();
});

test("Timeline_Should_CompareAndRestoreEdition_If_TodayToggled", async ({
  page,
}) => {
  await open(page);
  await page.locator(".year-tick-label").filter({ hasText: "1945" }).click();
  await page.locator("#compareBtn").click();
  await page.locator("#divide").fill("65");
  await expect(page.locator(".leaflet-tile-pane > .leaflet-layer")).toHaveCount(
    2,
  );
  await expect(page.locator("#comparison")).toHaveCSS("--split", "65%");

  for (const value of ["horizontal", "rising", "falling", "vertical"]) {
    await page.locator("#splitDirection").selectOption(value);
    await page.locator("#divide").fill("50");
    const box = (await page.locator("#comparison").boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(
      x + (value === "horizontal" ? 0 : 70),
      y + (value === "vertical" ? 0 : value === "falling" ? -70 : 70),
      { steps: 4 },
    );
    await page.mouse.up();
    expect(Number(await page.locator("#divide").inputValue())).toBeGreaterThan(
      50,
    );
  }

  await page.locator("#todayBtn").click();
  await expect(page.locator("#edition")).toHaveText("Today");
  await expect(page.locator("#comparison")).toBeHidden();
  await page.locator("#todayBtn").click();
  await expect(page.locator("#edition")).toHaveText("1945");
  expect(
    await page.evaluate(() => [
      localStorage.length,
      sessionStorage.length,
      document.cookie,
    ]),
  ).toEqual([0, 0, ""]);
  await page.reload();
  await expect(page.locator("#edition")).toHaveText("Today");
});

test("Timeline_Should_AdvanceUntilPaused", async ({ page }) => {
  await open(page);
  await page.locator("#playYears").click();
  await expect(page.locator("#edition")).toHaveText("1850");
  await expect(page.locator("#edition")).toHaveText("1881");
  await page.locator("#playYears").click();
  await expect(page.locator("#playYears")).toHaveAttribute(
    "aria-label",
    "Play timeline",
  );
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
  ] as const) {
    await page.locator(`[data-mode=${mode}]`).click();
    await expect(page.locator(".leaflet-control-attribution")).toContainText(
      mode === "aerialImage" ? "current" : "2010",
    );

    for (const [i, year] of years.entries()) {
      await page.locator("#yearSlider").fill(String(i));
      await expect(page.locator(".leaflet-control-attribution")).toContainText(
        String(year),
      );
    }
  }
});

test("Sidebar_Should_ExcludeHiddenControls_If_Collapsed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const toggle = page.locator("#sidebarToggle");
  const sidebar = page.locator("#sidebar");
  const title = page.locator("#titleSearch");
  await expect(sidebar).toHaveJSProperty("inert", true);
  await title.focus();
  await expect(title).not.toBeFocused();
  await page.locator("#filtersBtn").click();
  await title.focus();
  await expect(title).toBeFocused();
  await toggle.dispatchEvent("click");
  await expect(page.locator("#filtersBtn")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(sidebar.locator(":focus")).toHaveCount(0);
  await page.setViewportSize({ width: 1024, height: 844 });
  await expect(sidebar).toHaveJSProperty("inert", false);
  await title.focus();
  await expect(title).toBeFocused();
});

test("Layers_Should_StepThroughEditions_If_ArrowsArePressed", async ({
  page,
}) => {
  await open(page);
  const previous = page.locator("#previousEdition");
  const next = page.locator("#nextEdition");
  const slider = page.locator("#yearSlider");
  await expect(previous).toHaveCSS("width", "44px");
  await expect(next).toHaveCSS("height", "44px");
  const edition = page.locator("#edition");

  await expect(next).toBeDisabled();
  await previous.click();
  await expect(edition).toHaveText("2020");
  await expect(slider).toHaveAttribute("aria-valuetext", "2020");
  await page.locator('[data-mode="aerialImage"]').click();
  await expect(edition).toHaveText("2011");
  await slider.fill("2");
  await page.locator('[data-mode="digitalMap"]').click();
  await expect(edition).toHaveText("1970");
  await page.locator('[data-mode="aerialImage"]').click();
  await expect(edition).toHaveText("1970");
  await slider.fill("0");
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(edition).toHaveText("1945");
  await expect(page.locator(".leaflet-control-attribution")).toContainText(
    "1945",
  );
});

test("Sidebar_Should_PreserveFilters_If_MobileUserViewsDetails", async ({
  context,
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await context.route("**/data/archive.json", (route) =>
    route.fulfill({
      json: [
        { id: "1", signature: "A", title: "Museum", loc: "museumstrasse_52" },
      ],
    }),
  );
  await open(page);
  const filters = page.locator("#filtersBtn");
  await filters.click();
  await page.locator("#titleSearch").fill("Museum");
  await page.locator("#fitResultsBtn").click();
  await expect(page.locator("#sidebar")).toBeHidden();
  await page.locator(".pin-marker").first().click();
  await expect(page.locator(".entry-block h3")).toBeInViewport();
  await expect(page.locator("#entryCount")).toHaveText("1");
  await filters.click();
  await expect(page.locator("#titleSearch")).toHaveValue("Museum");
  await page.keyboard.press("Escape");
  await expect(filters).toBeFocused();
  await expect(page.locator("#mapArea")).not.toHaveAttribute("inert");
});

test("Sidebar_Should_OfferBothViews_If_MobilePanelIsClosed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const filters = page.locator("#filtersBtn");
  const details = page.locator("#detailsBtn");
  const close = page.getByRole("button", { name: "Close panel" });
  await expect(close).toBeHidden();
  await details.click();
  await expect(page.locator("#details")).toBeVisible();
  await expect(close).toBeVisible();
  await filters.click();
  await expect(page.locator("#filters")).toBeVisible();
  await close.click();
  await expect(close).toBeHidden();
  await expect(filters).toBeVisible();
  await expect(details).toBeVisible();
});

test("Layout_Should_KeepControlsInsideMap_If_ViewportChanges", async ({
  page,
}) => {
  await open(page);
  await page.locator("#compareBtn").click();

  for (const [width, height] of [
    [280, 380],
    [280, 480],
    [280, 640],
    [320, 320],
    [320, 460],
    [320, 500],
    [320, 568],
    [390, 500],
    [420, 320],
    [480, 320],
    [540, 380],
    [667, 320],
    [720, 380],
    [768, 1024],
    [933, 720],
    [1440, 900],
    [2560, 1440],
  ] as const) {
    await page.setViewportSize({ width, height });
    const map = page.locator("#mapArea");
    const bounds = await map.evaluate((area) => {
      const rect = area.getBoundingClientRect();
      const controls = Array.from(
        area.querySelectorAll(
          ".layer-mode-toggle, .leaflet-control-zoom, .map-tools, .leaflet-control-scale, #layerSelectorPanel, .edition, #yearSlider, #splitDirection, .leaflet-control-attribution",
        ),
        (element) => ({ element, box: element.getBoundingClientRect() }),
      );

      return controls.map(({ element, box }) => ({
        inside:
          Math.round(box.left) >= Math.round(rect.left) &&
          Math.round(box.top) >= Math.round(rect.top) &&
          Math.round(box.right) <= Math.round(rect.right) &&
          Math.round(box.bottom) <= Math.round(rect.bottom),
        overlaps: controls.some(
          ({ element: sibling, box: other }) =>
            !element.contains(sibling) &&
            !sibling.contains(element) &&
            other.left < box.right &&
            other.right > box.left &&
            other.bottom > box.top &&
            other.top < box.bottom,
        ),
      }));
    });
    expect(bounds, `${width}×${height}`).toEqual(
      Array.from({ length: 9 }, () => ({ inside: true, overlaps: false })),
    );
  }
});

test("Layout_Should_KeepYearSliderUsable_If_MapIsSmall", async ({ page }) => {
  await open(page);
  await page.locator("#compareBtn").click();

  for (const [width, height] of [
    [280, 380],
    [320, 320],
    [320, 460],
    [360, 420],
    [420, 320],
    [480, 320],
  ] as const) {
    await page.setViewportSize({ width, height });
    const slider = await page.locator("#yearSlider").boundingBox();
    expect(slider?.width, `${width}×${height}`).toBeGreaterThanOrEqual(64);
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
    await expect(page.locator("#filtersBtn")).toBeVisible();
    await expect(page.locator("#detailsBtn")).toBeVisible();
    await expect(page.locator("#sidebarToggle")).toBeHidden();

    if (width <= 932) {
      await page.locator("#filtersBtn").click();
      await expect(
        page.getByRole("button", { name: "Close panel" }),
      ).toBeVisible();
    }

    await expect(page.locator("#sidebar")).toBeInViewport();
    const right = await page
      .locator("#sidebar")
      .evaluate((sidebar) => sidebar.getBoundingClientRect().right);
    expect(right).toBe(width);

    if (dir) {
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await page.evaluate(() =>
          Promise.all(
            document
              .getAnimations()
              .filter((a) => a.effect?.getTiming().iterations !== Infinity)
              .map((a) => a.finished.catch(() => {})),
          ),
        );
        const name = `${width}-${colorScheme}.png`;
        const image = await page.screenshot({
          path: `${dir}/${name}`,
          animations: "disabled",
        });

        if (process.env.MAP_REFERENCE) {
          const reference = await readFile(
            `${process.env.MAP_REFERENCE}/${name}`,
          );
          expect(
            image.equals(reference),
            `Unexpected screenshot change in ${name}`,
          ).toBe(true);
        }
      }
    }

    if (width <= 932) {
      await page.locator("#sidebarToggle").click();
    }
  }
});
