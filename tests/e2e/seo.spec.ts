import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false });

test("Map_Should_OfferArchiveLinks_If_JavaScriptIsDisabled", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Historical photos of Winterthur",
  );
  await expect(
    page.getByRole("link", { name: "Bildarchiv Winterthur" }),
  ).toHaveAttribute("href", "https://bilddatenbank.winterthur.ch/");
  await expect(page.locator("#app")).toBeHidden();
});

test("Metadata_Should_UseOneCanonicalMapUrl", async ({ page, request }) => {
  await page.goto("./");
  const canonical = "https://norad32.github.io/win-archive-map/";
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    canonical,
  );
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    "content",
    canonical,
  );
  const schema = await page
    .locator('script[type="application/ld+json"]')
    .textContent();
  expect(JSON.parse(schema ?? "null")).toMatchObject({
    "@type": "WebApplication",
    url: canonical,
  });
  const sitemap = await request.get("./sitemap.xml");
  await expect(sitemap).toBeOK();
  expect(await sitemap.text()).toContain(`<loc>${canonical}</loc>`);
});
