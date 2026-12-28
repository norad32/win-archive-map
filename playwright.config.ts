import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "node_modules/.cache/map-tests",
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:8129/win-archive-map/",
    locale: "en-US",
    timezoneId: "Europe/Zurich",
  },
  webServer: { command: "node tests/server.ts", port: 8129 },
  projects: (["chromium", "firefox", "webkit"] as const).map((browserName) => ({
    name: browserName,
    use: { browserName },
  })),
});
