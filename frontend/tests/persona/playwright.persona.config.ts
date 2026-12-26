import { defineConfig } from "@playwright/test";

// Standalone config: no webServer, so it never starts or touches anything by itself.
export default defineConfig({
  testDir: ".",
  testMatch: /persona-smoke\.spec\.ts/,
  reporter: "list",
  fullyParallel: false,
  workers: 1,
  use: { trace: "retain-on-failure" },
});
