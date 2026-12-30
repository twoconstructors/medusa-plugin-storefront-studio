import { defineConfig, devices } from "@playwright/test"

/** `pnpm test:hosting`. It is not in the gate, because it needs the internet. */
export default defineConfig({
  testDir: ".",
  outputDir: "../../test-results",
  globalSetup: "./put-online.ts",
  workers: 1,
  timeout: 180_000,
  // Each save and each refresh goes through the internet.
  expect: { timeout: 45_000 },
  use: {
    ...devices["Desktop Chrome"],
    locale: "en-US",
    trace: "retain-on-failure",
  },
})
