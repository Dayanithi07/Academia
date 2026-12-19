import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "http://localhost:7860",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: devices["Desktop Chrome"],
    },
  ],
  webServer: {
    command: process.env.CI
      ? "uvicorn app.main:app --host 0.0.0.0 --port 7860"
      : ".\\.venv\\Scripts\\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 7860",
    cwd: "../backend",
      env: {
        PYTHONPATH: process.platform === "win32" ? "..;." : "..:.",
      },
    port: 7860,
    timeout: 120 * 1000,
    reuseExistingServer: !process.env.CI,
  },
});
