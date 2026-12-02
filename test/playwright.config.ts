import { defineConfig, devices } from "@playwright/test";

/**
 * FinAlly E2E config.
 *
 * Local:  BASE_URL defaults to http://localhost:8000 (start the app with LLM_MOCK=true first).
 * Docker: docker-compose.test.yml sets BASE_URL=http://app:8000.
 *
 * Specs share one backend/database, so they run serially in file order (01-, 02-, ...).
 */
const baseURL = process.env.BASE_URL ?? "http://localhost:8000";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  outputDir: "test-results",
  use: {
    baseURL,
    viewport: { width: 1600, height: 1000 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1600, height: 1000 } } }],
});
