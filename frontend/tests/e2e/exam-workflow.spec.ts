import path from "node:path";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";

// Full flow against a running stack (Vite :3000 + API :8000) using the demo accounts.
// Extraction calls Gemini and may take a minute; the test skips itself when it fails.
const WEB = process.env.E2E_WEB_URL ?? "http://localhost:3000";
const API = process.env.E2E_API_URL ?? "http://localhost:8000/api/v1";
const PASSWORD = process.env.E2E_PASSWORD ?? "";
const TEACHER = "r.verma@sxh.edu.in";
const HOD = "m.nair@sxh.edu.in";
const STUDENT = "a.iyer@sxh.edu.in";
const PDF = path.resolve(__dirname, "../../../docs/sample/physics_unit_test.pdf");
const TOKEN_KEY = "academia_access_token_v1";
const EXAM_TITLE = `E2E Exam ${Date.now()}`;

test.use({ baseURL: WEB });
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

let teacherToken = "";
let paperId = "";
let skipReason = "";

async function login(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext({ baseURL: WEB })).newPage();
  await page.goto("/login");
  await page.getByLabel("Email or Username").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Login" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30_000 });
  return page;
}

const authed = (token: string) => ({ Authorization: `Bearer ${token}` });

async function cleanup(request: APIRequestContext) {
  if (!teacherToken) return;
  const headers = authed(teacherToken);
  const exams = await request.get(`${API}/teacher/exams`, { headers }).then((r) => (r.ok() ? r.json() : []));
  for (const e of exams.filter((x: { title: string }) => x.title === EXAM_TITLE)) {
    await request.delete(`${API}/teacher/exams/${e.id}`, { headers });
  }
  if (paperId) {
    const qs = await request.get(`${API}/teacher/papers/${paperId}/questions`, { headers }).then((r) => (r.ok() ? r.json() : []));
    for (const q of qs) await request.delete(`${API}/teacher/questions/${q.id}`, { headers });
  }
}

test.beforeAll(() => {
  if (!PASSWORD) skipReason = "Set E2E_PASSWORD to the demo account password (see scripts/demo_seed.py).";
});

test.afterAll(async ({ playwright }) => {
  // Best effort: there is no paper-delete endpoint, so the (now empty) paper row remains.
  const request = await playwright.request.newContext();
  try { await cleanup(request); } finally { await request.dispose(); }
});

test("teacher uploads, HOD approves, teacher publishes, student takes the exam", async ({ browser, request }) => {
  test.skip(!!skipReason, skipReason);

  // Teacher uploads the sample paper and reviews the extracted questions.
  const teacher = await login(browser, TEACHER);
  teacherToken = (await teacher.evaluate((k) => localStorage.getItem(k), TOKEN_KEY)) ?? "";
  await teacher.goto("/teacher/upload");
  await teacher.locator('input[type="file"]').setInputFiles(PDF);
  await teacher.getByRole("button", { name: "Upload and extract" }).click();
  const failed = teacher.getByRole("alert");
  const reviewed = teacher.waitForURL(/\/teacher\/papers\/[^/]+\/extract/, { timeout: 150_000 }).then(() => true);
  const rejected = failed.waitFor({ timeout: 150_000 }).then(() => false);
  if (!(await Promise.race([reviewed, rejected]))) {
    test.skip(true, `Extraction failed (missing Gemini key or API error): ${await failed.innerText()}`);
  }
  paperId = teacher.url().match(/papers\/([^/]+)\/extract/)![1];
  await expect(teacher.getByLabel(/Question 1 correct answer A/)).toBeVisible({ timeout: 30_000 });
  await teacher.getByRole("button", { name: "Submit to HOD" }).click();
  await teacher.waitForURL((u) => !u.pathname.includes("/extract"));

  // A different user (HOD) approves it into the bank.
  const hod = await login(browser, HOD);
  await hod.goto(`/hod/papers/${paperId}/review`);
  await hod.getByRole("button", { name: "Approve into question bank" }).click();
  await hod.waitForURL((u) => !u.pathname.includes("/review"));
  await hod.context().close();

  // Questions are in the bank; teacher builds and publishes an exam.
  await teacher.goto("/teacher/exams/new?class=12&subject=Physics");
  await expect(teacher.getByRole("heading", { name: /Approved questions \([1-9]/ })).toBeVisible({ timeout: 30_000 });
  await teacher.getByLabel("Title").fill(EXAM_TITLE);
  for (const btn of await teacher.getByRole("button", { name: "Select all" }).all()) await btn.click();
  await teacher.getByRole("button", { name: /Publish exam/ }).click();
  await expect(teacher.getByRole("status")).toContainText(`Published "${EXAM_TITLE}"`);
  await teacher.context().close();

  // Student starts, answers, submits and sees the results.
  const student = await login(browser, STUDENT);
  await student.goto("/student/exams");
  const card = student.locator("article", { hasText: EXAM_TITLE });
  await card.getByRole("button", { name: "Start Examination" }).click();
  await student.waitForURL(/\/student\/exams\/[^/]+\/live/);
  for (let i = 0; i < 100; i++) {
    const radio = student.locator('input[type="radio"]').first();
    if (await radio.isVisible().catch(() => false)) await radio.check({ force: true });
    else if (await student.locator("textarea").first().isVisible().catch(() => false)) await student.locator("textarea").first().fill("E2E answer");
    const last = student.getByRole("button", { name: "Finish" });
    if (await last.isVisible().catch(() => false)) { await last.click(); break; }
    await student.getByRole("button", { name: "Save & Next" }).click();
  }
  await student.getByRole("button", { name: "Confirm Final Submit" }).click();
  await student.goto("/student/results");
  await expect(student.getByText("Question-by-Question Review")).toBeVisible({ timeout: 30_000 });
  await student.context().close();
  await teacher.context().close().catch(() => undefined);
});
