import { defineConfig, devices } from '@playwright/test';

// The navigation spec drives the dev servers you already run (Vite :3000, API :8000).
export default defineConfig({
  testDir: '.',
  testMatch: 'navigation-cache.spec.ts',
  reporter: 'list',
  use: { ...devices['Desktop Chrome'] },
});
