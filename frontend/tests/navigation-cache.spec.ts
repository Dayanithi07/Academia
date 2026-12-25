// Navigation must never wait on the network once a page has been visited. Needs the dev servers
// (Vite :3000, API :8000) and the seeded HOD demo account.
// Run: npx playwright test -c tests/playwright.navigation.config.ts
import { expect, test, type Page } from '@playwright/test';

const API_DELAY_MS = 1500; // every data response is slowed, so a blocking read cannot hide
const PAINT_BUDGET_MS = 1000; // below the delay: the page must come from the cache

const isData = (url: string) => url.includes('/api/v1/') && !url.includes('/auth/');

async function openSidebar(page: Page, name: string | RegExp, heading: string): Promise<number> {
  const started = Date.now();
  await page.getByRole('navigation', { name: /HOD Navigation/ }).first().getByRole('button', { name }).click();
  await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible({ timeout: 15_000 });
  return Date.now() - started;
}

test('repeat navigation paints from the cache and revalidates each path at most once', async ({ page }) => {
  test.setTimeout(180_000);
  const requests: string[] = [];
  await page.route(
    (url) => isData(url.toString()),
    async (route) => {
      if (route.request().method() === 'GET') {
        requests.push(new URL(route.request().url()).pathname);
        await new Promise((resolve) => setTimeout(resolve, API_DELAY_MS));
      }
      await route.continue();
    }
  );

  await page.goto('http://localhost:3000/login');
  await page.getByPlaceholder('name@school.edu.in').first().fill('m.nair@sxh.edu.in');
  await page.getByPlaceholder('Enter your password').fill('Academia#2026');
  await page.getByRole('button', { name: 'Login', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'HOD Dashboard' }).first()).toBeVisible({ timeout: 30_000 });

  // First visits fill the cache (and let the idle prefetch finish).
  await openSidebar(page, /Approved Submissions/, 'Approved Submissions');
  await openSidebar(page, /Duplicate Review/, 'Semantic Duplicate Review');
  await openSidebar(page, /Academic Reports/, 'Academic Reports');
  await openSidebar(page, /HOD Dashboard/, 'HOD Dashboard');
  await page.waitForTimeout(3 * API_DELAY_MS);

  // Inside the fresh window: no data request at all.
  requests.length = 0;
  for (const [name, heading] of [
    [/Approved Submissions/, 'Approved Submissions'],
    [/Duplicate Review/, 'Semantic Duplicate Review'],
    [/HOD Dashboard/, 'HOD Dashboard'],
    [/Academic Reports/, 'Academic Reports'],
    [/HOD Dashboard/, 'HOD Dashboard'],
  ] as const) {
    expect(await openSidebar(page, name, heading)).toBeLessThan(PAINT_BUDGET_MS);
  }
  expect(requests, 'no request while the data is fresh').toEqual([]);

  // Past the fresh window (dev-only hook ages the cache): still instant, one revalidation per path.
  await page.evaluate(() =>
    (window as unknown as { __academiaCache: { ageEntries: (ms: number) => void } }).__academiaCache.ageEntries(2 * 60_000)
  );
  requests.length = 0;
  for (const [name, heading] of [
    [/Approved Submissions/, 'Approved Submissions'],
    [/Duplicate Review/, 'Semantic Duplicate Review'],
    [/Approved Submissions/, 'Approved Submissions'],
    [/HOD Dashboard/, 'HOD Dashboard'],
    [/Academic Reports/, 'Academic Reports'],
    [/HOD Dashboard/, 'HOD Dashboard'],
  ] as const) {
    expect(await openSidebar(page, name, heading)).toBeLessThan(PAINT_BUDGET_MS);
  }
  await page.waitForTimeout(2 * API_DELAY_MS);

  const perPath = requests.reduce<Record<string, number>>((acc, p) => ({ ...acc, [p]: (acc[p] ?? 0) + 1 }), {});
  for (const [path, count] of Object.entries(perPath)) {
    expect(count, `${path} revalidated more than once`).toBeLessThanOrEqual(1);
  }
});
