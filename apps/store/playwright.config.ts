import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
  testDir: "./integration-tests/browser",
  outputDir: "./test-results",
  globalSetup: "./integration-tests/browser/start-store.ts",
  // The tests share one store and one database.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    ...devices["Desktop Chrome"],
    locale: "en-US",
    trace: "retain-on-failure",
    // In production, Medusa's admin refuses a login over plain HTTP.
    extraHTTPHeaders: { "x-forwarded-proto": "https" },
  },
})
