import { config } from "dotenv";
import { defineConfig, devices } from "@playwright/test";

config({ path: "apps/control-plane/.env.e2e" });
/**
 * Base URL for the app. Set PLAYWRIGHT_BASE_URL in apps/control-plane/.env.e2e or the environment (e.g. http://localhost:4321).
 * Run with: pnpm run dev in one terminal, then pnpm test:e2e in another.
 */
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:4321";

export default defineConfig({
  testDir: "./test/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "on-first-retry",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // Uncomment for cross-browser:
    // { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    // { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  timeout: 60_000,
  expect: { timeout: 10_000 },
});
