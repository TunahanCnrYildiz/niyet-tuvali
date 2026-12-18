import { defineConfig, devices } from "@playwright/test";

// End-to-end tests run against the local dev server in "local" store mode, with /api/intent and the
// weather API mocked: no LLM, no Supabase, no network. Fixed locale, time zone and viewport.
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01 } },
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:5180",
    locale: "tr-TR",
    timezoneId: "Europe/Istanbul",
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command: "npx vite --port 5180 --strictPort --bypass-lock",
    url: "http://localhost:5180",
    reuseExistingServer: false,
    env: { VITE_STORE: "local" },
  },
});
