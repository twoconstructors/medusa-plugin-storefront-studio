import { defineConfig, devices } from "@playwright/test"
import workers from "./integration-tests/workers"

export default defineConfig({
  testDir: "./integration-tests/browser",
  outputDir: "./test-results",
  globalSetup: "./integration-tests/browser/start-store.ts",
  // The tests of one file run one by one, and so do the files of one worker.
  workers,
  // A test that passes only the second time fails the run too, by the reporter.
  retries: 1,
  reporter: [
    [process.env.CI ? "dot" : "list"],
    ["./integration-tests/browser/flaky-reporter.ts"],
  ],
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
