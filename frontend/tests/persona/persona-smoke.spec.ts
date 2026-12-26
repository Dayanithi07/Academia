// Persona smoke skeleton for the UX test plan (docs/architecture/UX_TEST_PLAN.md).
//
// SKIPPED unless PERSONA_BASE_URL is set, and each role is skipped unless its credentials are set:
//   PERSONA_BASE_URL=http://localhost:3000
//   PERSONA_ADMIN_EMAIL / PERSONA_ADMIN_PASSWORD, PERSONA_HOD_*, PERSONA_TEACHER_*, PERSONA_STUDENT_*
// Point it at a local or staging stack seeded with demo data. NEVER the shared or production database.
// It only takes screenshots and records timings; it does not change data. Run explicitly, it is not part
// of the default Playwright project:
//   npx playwright test --config=tests/persona/playwright.persona.config.ts
import { test, expect, devices } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const base = process.env.PERSONA_BASE_URL;
const outDir = path.join("test-results", "persona");

const roles = {
  Admin: { prefix: "PERSONA_ADMIN", landing: /\/admin/ },
  HOD: { prefix: "PERSONA_HOD", landing: /\/hod/ },
  Teacher: { prefix: "PERSONA_TEACHER", landing: /\/teacher/ },
  Student: { prefix: "PERSONA_STUDENT", landing: /\/student/ },
} as const;

const profiles = {
  desktop: {},
  "mobile-360": { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true },
  "slow-network": {},
} as const;

test.skip(!base, "PERSONA_BASE_URL is not set");
test.beforeAll(() => fs.mkdirSync(outDir, { recursive: true }));

for (const [profile, options] of Object.entries(profiles)) {
  for (const [role, cfg] of Object.entries(roles)) {
    const email = process.env[`${cfg.prefix}_EMAIL`];
    const password = process.env[`${cfg.prefix}_PASSWORD`];

    test(`${profile} / ${role}: login lands on the role home`, async ({ browser }) => {
      test.skip(!email || !password, `${cfg.prefix}_EMAIL / _PASSWORD not set`);
      const context = await browser.newContext({ baseURL: base, ...devices["Desktop Chrome"], ...options });
      const page = await context.newPage();
      if (profile === "slow-network") {
        const cdp = await context.newCDPSession(page);
        await cdp.send("Network.emulateNetworkConditions", {
          offline: false, latency: 300, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8,
        });
      }

      const started = Date.now();
      await page.goto("/login");
      await page.screenshot({ path: path.join(outDir, `${profile}-${role}-1-login.png`) });
      await page.getByLabel(/email/i).fill(email!);
      await page.getByLabel(/password/i).first().fill(password!);
      await page.getByRole("button", { name: /sign in|log in|login/i }).click();
      await expect(page).toHaveURL(cfg.landing, { timeout: 30_000 });
      const seconds = (Date.now() - started) / 1000;
      await page.screenshot({ path: path.join(outDir, `${profile}-${role}-2-home.png`), fullPage: true });
      fs.appendFileSync(path.join(outDir, "timings.csv"), `${profile},${role},login_to_home_seconds,${seconds.toFixed(1)}\n`);

      // Mobile: nothing should force horizontal scrolling on the landing page.
      if (profile === "mobile-360") {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect.soft(overflow, "horizontal overflow in px").toBeLessThanOrEqual(1);
      }
      await context.close();
    });
  }
}

test("login page rejects a wrong password with a readable message", async ({ page }) => {
  await page.goto(`${base}/login`);
  await page.getByLabel(/email/i).fill("nobody@example.test");
  await page.getByLabel(/password/i).first().fill("definitely-wrong");
  await page.getByRole("button", { name: /sign in|log in|login/i }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible({ timeout: 15_000 });
  await expect(alert).not.toContainText(/internal server error|traceback|undefined/i);
});
