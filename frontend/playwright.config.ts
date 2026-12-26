import { defineConfig, devices } from "@playwright/test";

// The Vite dev server (default port 3000). Override with E2E_BASE_URL, e.g. for a preview build.
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: devices["Desktop Chrome"],
    },
  ],
  webServer: {
    command: "npm run dev",
    url: baseURL,
    timeout: 120 * 1000,
    // Never starts a second server when one is already running (the usual case).
    reuseExistingServer: true,
  },
});
