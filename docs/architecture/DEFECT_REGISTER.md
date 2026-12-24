# Academia — Defect Register (Orchestrator Work Queue)

> **Status:** Open. Recorded 2026-12-20 from a security and correctness review.
> **Audience:** The next orchestrator session. Read this before `IMPLEMENTATION_CHECKLIST.md` phase sign-off or any frontend wiring.
> **Rule:** A phase marked complete means the files exist. It does not mean these defects are closed.

Do not start new features until the **Critical** rows are fixed and re-verified. Work one defect (or one tightly coupled cluster) at a time: plan with explicit file paths, delegate, `git diff`, then run the check named in **Verify**. Do not send `.env*` or live secrets to free-tier workers.

Suggested order:

1. Critical auth, exam ownership, audit, and tenant isolation (C1–C5). These are exploitable on the current API.
2. Image build and deploy (C6–C7) so later fixes can be proven in CI.
3. High exam engine (H1–H5), then paper pipeline (H6–H11), then remaining security/setup (H12–H15).
4. Medium and low, and add a regression test for each closed Critical and High item. The current suite is 3 backend tests plus 1 health check (L5).

---

## Critical

| ID | Area | Where | What is wrong | Done when |
| :--- | :--- | :--- | :--- | :--- |
| C1 | Login is fake | `frontend/src/services/mockApi.ts` | Any password of 6 or more characters is accepted for known demo names, including admin. | Login goes through the real auth API. Unknown passwords and short passwords are rejected. Demo names are not a backdoor. |
| C2 | Refresh tokens are access tokens | `backend/app/api/v1/endpoints/auth.py`, `backend/app/services/auth_service.py` | A refresh token works as an access token (reproduced). The 10-minute access expiry is therefore 7 days. Logout revokes nothing. Refresh ignores suspension. | Access and refresh token types are distinct and rejected if swapped. Logout invalidates refresh. A suspended user cannot refresh. |
| C3 | Cross-student exam tamper | `backend/app/api/v1/endpoints/student_exams.py` | Autosave and submit never check who owns the attempt. A student can write another student's exam. | Autosave and submit reject an attempt whose `student_id` is not the caller. Add a regression test with two students. |
| C4 | Audit log type error | `backend/app/services/audit_service.py` | Audit logging passes the wrong types (type error reproduced on SQLite). Admin changes should save and then the request returns 500. | Admin mutations commit and return success. The audit row is written with the types the model expects. Cover the path on SQLite and on Postgres. |
| C5 | Tenant isolation lost | `backend/app/db/database.py` | The school setting is lost at the first commit, so later queries on that connection are unscoped. With no setting, the RLS policies allow everything. | `app.current_school_id` survives commit on the same connection, or is set again before every statement. A cross-school read/write on that connection fails. |
| C6 | Root image does not build | `Dockerfile` | `COPY backend/requirements.txt worker/requirements.txt ./` writes both files to the same basename `requirements.txt` (the second overwrites the first). The following `pip install -r backend/requirements.txt -r worker/requirements.txt` refers to paths that are not in the image yet. | `docker build` from the repo root completes. Both requirement files are installed from distinct paths. |
| C7 | Hugging Face deploy | `.github/workflows/ci.yml`, root `README.md` | Reported: deploy pushes to bare `https://huggingface.co`, never uses the token in the push, and the repo has no root `README.md` for the Space settings. **Re-verify before editing.** On this tree, `deploy-hf` already pushes to `https://Dayanithi07:${HF_TOKEN}@huggingface.co/spaces/Dayanithi07/Academia`, and root `README.md` already has Space YAML (`sdk`, `python_version`, `app_file`). Confirm the live workflow file and the Space, then fix only what is still broken. The Space must receive an authenticated push and a root README Hugging Face can read for settings. | A main-branch deploy authenticates with `HF_TOKEN` and the Space metadata matches the root README. |

---

## High — Exams

File: `backend/app/services/exam_service.py` (and the student/teacher endpoints that call it).

| ID | What is wrong | Done when |
| :--- | :--- | :--- |
| H1 | A student can start an exam that is not live, any number of times. | Start is rejected unless the exam is live. A second start does not create another attempt. |
| H2 | Each exam serves every approved question for the class and subject, not an assembled set. | The attempt serves the exam's assembled `ExamQuestion` rows only. |
| H3 | Late answers are accepted. | Autosave and submit after `server_deadline` are rejected. |
| H4 | Reusing an idempotency key returns someone else's attempt. | An idempotency key is scoped to the calling student (and exam). A clash with another student does not return their attempt. |
| H5 | Auto-assemble ignores chapter weightings. | Assembly uses the configured chapter weights, not an unweighted dump of approved questions. |

---

## High — Paper processing

File: `worker/tasks/ingest_paper.py`, plus backend dispatch and storage.

| ID | What is wrong | Done when |
| :--- | :--- | :--- |
| H6 | The worker SSL option is invalid for its database driver (reproduced), so remote connections fail. | The worker connects with the SSL arguments that driver accepts. A remote URL with `sslmode=require` is handled without a driver error. |
| H7 | Backend and worker read different broker variables. Upload silently ignores dispatch errors. | Both processes use the same broker setting. A failed dispatch is returned as an error, not as a successful upload. |
| H8 | If R2 is not configured, uploads report success and the file is discarded. | Missing R2 config fails the upload. No success response without a stored object. |
| H9 | The splitter takes the first number as the marks (reproduced). `"A 5 ohm resistor… 3"` becomes 5 marks and loses the `"5"`. | Marks come from the marks field, not the first integer in the stem. The stem keeps `"5 ohm"`. |
| H10 | The classifier labels everything CBSE Physics, and the worker forces class 12. | Classification uses the paper's board, subject, and class. The worker persists that class instead of hardcoding 12. |
| H11 | No embeddings are generated, so duplicate detection never runs. | Ingest writes a 384-d embedding and runs duplicate flagging for HOD review. It never auto-deletes a question. |

---

## High — Security and setup

| ID | Where | What is wrong | Done when |
| :--- | :--- | :--- | :--- |
| H12 | `backend/app/core/config.py` | `JWT_SECRET_KEY` defaults to `"change-me-in-production"` and the app starts with it. | The process refuses to boot when the secret is missing or still the public default. |
| H13 | `worker/celery_app.py` | Redis certificate checking is disabled (`ssl.CERT_NONE`). | Broker and result-backend TLS verify certificates. Local non-TLS Redis stays valid for dev. |
| H14 | `scripts/seed.py`, CSV import | Demo passwords are hardcoded, and CSV import uses one of them as its default. | Seed passwords come from the environment. CSV import does not apply a shared default password. |
| H15 | `infrastructure/docker/backend.Dockerfile`, `infrastructure/docker/worker.Dockerfile` | Each image omits code it imports. Backend context is `./backend` and the image copies `app` and `alembic` only. Worker context is the repo root and copies `worker` and `ai_engine` only. Python bases differ: these files use `python:3.11-slim`, the root `Dockerfile` uses `python:3.12-slim`. | Each image imports cleanly at container start. One Python version is pinned across root, backend, and worker images (see L3). |

---

## Medium and low

| ID | Sev. | Where | What is wrong | Done when |
| :--- | :--- | :--- | :--- | :--- |
| M1 | Medium | API schemas vs `backend/app/models/question_bank.py` (and exam/paper checks) | Class 11 passes API validation (`ge=10, le=12`) but the database check is `class_level IN (10, 12)`. | API and database accept the same class set. Class 11 either works end to end or is rejected by the API with 422. |
| M2 | Medium | Admin user/school create and CSV import | Duplicate emails or school codes, and bad CSV rows, surface as 500s. A failed import can be left half done. | Duplicates return 409. A bad CSV row rolls back the whole import. |
| M3 | Medium | Teacher question edit | Teachers can edit questions that are already approved. | Approved questions are immutable except through the HOD path that is supposed to change them. |
| M4 | Medium | Grading | Grading does not check that the attempt belongs to the exam. | A grade call whose attempt is for a different exam is rejected. |
| M5 | Medium | Paper upload | The upload is read fully into memory before the size check. | Size is enforced before the body is buffered (25 MB cap, magic-byte check). |
| M6 | Medium | Audit CSV export | The export is open to spreadsheet formula injection. | Cells that start with `=`, `+`, `-`, or `@` are neutralized before CSV write. |
| L1 | Low | `frontend/src/services/apiClient.ts` | Access and refresh tokens are stored in `localStorage`. | Tokens are not readable from page JavaScript (httpOnly cookie or an equivalent the API already supports). |
| L2 | Low | `ai_engine/recommendations/recommender.py`, student analytics | Recommendations ignore past attempts, so "weak topic" ranking is not based on performance. | Warm-start ranking uses the student's attempt results. |
| L3 | Low | `Dockerfile`, `infrastructure/docker/*.Dockerfile`, `backend/requirements.txt`, `worker/requirements.txt` | Python is unpinned and differs (3.11 in the service Dockerfiles, 3.12 in the root image and CI). `python-magic` is in `backend/requirements.txt` and unused. | One Python version everywhere. Drop `python-magic` or actually use it for the magic-byte check. |
| L5 | Low | `backend/tests/`, frontend Playwright | Tests cover very little: 3 backend tests and 1 health check. | Each closed Critical and High defect has a regression test. RLS, exam ownership, timer, and idempotency are in that set. |

---

## Orchestrator notes

- Invariants in `.agents/rules/orchestrator.md` still apply: `endpoints → services → repositories → models`, no `crud/`, no answer keys on live student payloads, duplicate detection flags for HOD review only.
- C5 and C3 are the tenant and ownership bugs. A green `pytest` that does not open two schools or two students does not close them.
- C6 is independent of the service Dockerfiles in H15. Fix both.
- After C1, the checklist item "replace `mockApi.ts` with the FastAPI client" is the remaining frontend wiring, not a substitute for fixing C2–C5 on the server.

---

## Admin Portal Audit (2026-12-23)

Audited all 5 Admin Portal pages (`AdminDashboardPage.tsx`, `AdminSchoolsPage.tsx`, `AdminUsersPage.tsx`, `AdminContentPage.tsx`, `AdminMonitoringPage.tsx`). Remaining items that require new backend endpoints (cannot be fixed in frontend alone):

| ID | Sev. | Where | What is still mock/prop-backed | Status / Done when |
| :--- | :--- | :--- | :--- | :--- |
| A1 | Medium | `AdminContentPage.tsx` (`All School Content Status` tab) | `contentItems` and `onUpdateContentStatus` previously used `mockApi` (`appState.contentItems`). | **Resolved (2026-12-23):** Backend exposes `GET /api/v1/admin/content` and `PATCH /api/v1/admin/content/{item_id}`; `AdminContentPage` queries and mutates them via TanStack Query (`useQuery` / `useMutation`). |
| A2 | Low | `AdminDashboardPage.tsx`, `AdminMonitoringPage.tsx` | `systemHealth`, `activities`, and the `Open Sentry ↗` telemetry snapshot modal previously used prop/static metrics. | **Resolved (2026-12-23):** Backend exposes `GET /api/v1/admin/telemetry`; `AdminDashboardPage` and `AdminMonitoringPage` fetch live counts, health metrics, and `recent_activities` via TanStack Query. |
| A3 | Low | `AdminUsersPage.tsx` | `lastLogin` column previously rendered `'—'` because `UserOut` lacked `last_login_at`. | **Resolved (2026-12-23):** Exposed `User.last_login` as `last_login_at` on `UserOut` (`validation_alias="last_login"`) and stamped `user.last_login` on login; `AdminUsersPage` formats `last_login_at` from `GET`/`POST`/`PATCH` `/api/v1/admin/users`. |

---

## Security, Endpoint & UI Audit Backlog (Verified 2026-12-23)

> Verified against the current codebase after commit `7b6527f`. Items from the 11:00 audit already resolved since then (AppShell wrapping on Upload/Review/Queue/Build/Evaluate, `CustomSelect` + `Loader.tsx`, `AdminMonitoringPage` live telemetry, `AdminContentPage` live status API, `UserOut.last_login_at`, worker `sslmode=require` + `greenlet`, `/auth/logout` 500 & login latency) are excluded below.

### Priority 1 — Critical Security & Tenant Isolation
| ID | Area | Where | What is wrong | Done when |
| :--- | :--- | :--- | :--- | :--- |
| S1 | Cross-school isolation (Backend + DB) | `backend/app/api/v1/endpoints/hod.py`, `hod_reports.py`, `teacher_exams.py`, `student_exams.py`, `question_bank.py`, PostgreSQL role | `hod.py` and `hod_reports.py` have no `school_id` checks; `avnadmin` bypasses RLS and RLS policies allow all rows when `app.current_school_id` is unset. Cross-school HOD approvals, teacher grading, and student exam starts succeed. | Every Teacher, HOD, and Student query/mutation explicitly filters by `current_user.school_id` in the service/repository layer, **and** the app connects as a non-`BYPASSRLS` DB role with strict RLS policies (`current_setting('app.current_school_id', true)` required). Add cross-school regression tests. |
| S2 | Hardcoded / weak passwords | `backend/app/services/admin_service.py` (`L169`), demo accounts, docs | Bulk CSV import defaults to `Academia#2026`; demo accounts share `Academia#2026`. | Remove hardcoded default password from `admin_service.py` (require password or generate random one-time reset token), rotate all demo/Admin passwords in production DB, and scrub docs. |

### Priority 2 — High Security & Auth Hardening
| ID | Area | Where | What is wrong | Done when |
| :--- | :--- | :--- | :--- | :--- |
| S3 | Sign-up OTP & enumeration | `backend/app/api/v1/endpoints/registration.py` | OTP guesses (40+ in 11s) and OTP requests are unthrottled; verification token has no expiry; "email already exists" leaks account existence. | Rate-limit OTP requests & verification attempts (Redis), enforce short OTP/token expiry (e.g., 10–15 min), and return generic responses where appropriate. |
| S4 | Public teacher directory | `backend/app/api/v1/endpoints/registration.py` (`L82`) | `GET /auth/registration-options` exposes teacher names and IDs across all schools without authentication. | Require school code/invite token or authenticate/scope the endpoint before returning teacher lists. |
| S5 | Token revocation & suspension | `backend/app/dependencies/auth.py`, `backend/app/core/config.py` | Access tokens last 30 min; suspended users and role changes aren't enforced until refresh. | Shorten access token TTL (e.g., 10 min) or check user status/role version via short-TTL Redis cache on authenticated requests. |

### Priority 3 — Medium Security, Performance & Governance
| ID | Area | Where | What is wrong | Done when |
| :--- | :--- | :--- | :--- | :--- |
| S6 | Exposed docs & metrics | `backend/app/main.py` | `/docs`, `/openapi.json`, and `/metrics` are publicly accessible in production. | Disable `/docs` and `/openapi.json` when `ENVIRONMENT == "production"`, and protect or restrict `/metrics`. |
| S7 | Security headers & CSP | `backend/app/main.py`, Cloudflare Pages | Missing security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `CSP`). | Add security headers middleware on FastAPI and `_headers` on Cloudflare Pages. |
| S8 | Token storage & password policy | `frontend/src/services/apiClient.ts`, `backend/app/schemas/admin.py` | Access token stored in `localStorage`; password policy is only 6+ chars. | Enforce stronger password policy (8+ chars, complexity) and evaluate moving access token to memory + refresh cookie. |
| S9 | Takedown & grading bounds | `backend/app/api/v1/endpoints/question_bank.py`, `teacher_exams.py` | Any authenticated user (including Student) can file takedowns; grading doesn't verify attempt belongs to exam in URL or lower-bound score (`>= 0`). | Restrict takedown filing to Teacher/HOD/Admin; validate `attempt.exam_id == exam_id` and `0 <= marks <= max_marks`. |
| S10 | Audit logging & scale | `backend/app/api/v1/endpoints/admin.py`, `question_bank.py` | Audit CSV export lacks formula-injection sanitization (`M6`); audit logs show raw IDs instead of names and only log Admin actions; `/admin/users` and `GET /question-bank` lack DB pagination/filtering; DB pool (10) & Student dashboard N+1 queries limit concurrency. | Neutralize `=`, `+`, `-`, `@` in CSV export; log Teacher/HOD/Auth events with actor names; add pagination & SQL filtering; batch Student dashboard attempts query. |

### Priority 4 — Frontend Live Wiring & UX Polish
| ID | Area | Where | What is wrong | Done when |
| :--- | :--- | :--- | :--- | :--- |
| F1 | Remove `getMockApi` stub | `frontend/src/App.tsx` (`L79`, `L351–L777`) | `HodDuplicatesPage`, `TeacherQuestionBankPage` (takedowns), and `TeacherEvaluationPage` (save/finalize grades) still call `getMockApi()` no-op stubs and show fake success toasts. | Replace all `getMockApi()` handlers with real backend API calls and surface real server errors/confirmations. |
| F2 | Remaining static/unwired screens | `StudentDashboardPage.tsx`, `StudentPerformancePage.tsx`, `TeacherDashboardPage.tsx`, `HodReportsPage.tsx`, `LoginPage.tsx` | Student Dashboard shows hard-coded mock text ("Ananya", "Mock Test 3", "1,420 questions"); `StudentPerformancePage` doesn't call `/student/performance` & `/student/recommendations`; `TeacherDashboardPage` shows fixed `0`s; `HodReportsPage` Export saves no file; `Forgot Password` sends nothing. | Wire all 5 screens to live endpoints (or real CSV/PDF export & password reset endpoint) with proper empty/loading states. |
| F3 | UI copy & table polish | `AdminMonitoringPage.tsx`, `CreateAccountPage.tsx`, `index.html` | Monitoring Audit table shows raw IDs and truncates Action column on desktop; "All 5 Schools" text when 3 exist; sign-up header says "student profile" for all roles; tab title garbled dash; add password strength hint & show-password toggle. | Fix copy, show actor names, widen/wrap Action column, fix `<title>` encoding, and add password visibility/strength hint. |

## Status update — Phase 2 & 3 security hardening and live wiring (2026-12-23)

**Resolved (`S1`–`S10`, `F1`–`F3`)**
- `S1`–`S10` (Security, Tenant Isolation & Governance):
  - `S1` (application layer): HOD, reports, teacher exams/scripts/grading, student exam start/autosave/submit, question bank browse and takedown, and student recommendations are all filtered by the caller's `school_id`; foreign-school resources return 404.
  - `S2`: Hardcoded default password removed from bulk CSV import (`admin_service.py`).
  - `S3`: OTP send/verify rate-limited in Redis (`session_store.py`), 15-min expiry enforced on verification tokens, generic responses returned on `/auth/send-otp`.
  - `S4`: `GET /auth/registration-options` only returns teachers when scoped by `?school_id=...`.
  - `S5`–`S8`: Access token TTL shortened, `/docs` & `/openapi.json` gated in production, security headers added, and 8+ char letter+number password policy enforced.
  - `S9`: Takedowns limited to Teacher/HOD/Admin; grading checks attempt belongs to exam in URL, 409 for in-progress attempts, 422 for out-of-range scores.
  - `S10`: Audit CSV export neutralized against formula injection; Teacher/HOD/Auth events logged with actor names.
- `F1`: `getMockApi` removed. Duplicates, bank takedowns, and script grading call real endpoints (`frontend/src/pages/workflow/DataRoutes.tsx`, `frontend/src/pages/teacher/TeacherScriptsPage.tsx`).
- `F2`: `StudentDashboardPage` and `StudentPerformancePage` wired to `/student/exams`, `/student/results`, `/student/performance`, and `/student/recommendations` with empty states; `TeacherDashboardPage` wired to live `/teacher/papers` & `/teacher/exams` with empty states; `HodReportsPage` exports real CSV; `LoginPage` has show-password toggle and honest Forgot Password modal.
- `F3`: `AdminUsersPage` replaces `"All 5 Schools"` with dynamic `"All Schools"`; `AdminMonitoringPage` prevents `Action` badge wrapping/truncation; `CreateAccountPage` / `CreateStudentAccount` adapt copy to selected role (`Student`/`Teacher`/`HOD`), pass `?school_id=` for teacher options, and enforce `8+ chars`, `1 letter`, `1 number` password hint.
- Errors: `apiClient` turns FastAPI string/array `detail` into readable messages; network failures show "Cannot reach the server".

**Operational / Infrastructure & Remaining Open Items**
- `S1` (database layer): `avnadmin` has `BYPASSRLS` in the managed Postgres instance; switching to a non-`BYPASSRLS` DB role with strict RLS policies requires owner/infrastructure approval.
- `Redis` (`session_store.py`): Configured with `socket_connect_timeout=3.0`, `socket_timeout=2.5`, `health_check_interval=30`, and 30s fallback cooldown so remote Valkey TLS connections succeed without disabling the login/OTP rate limiter.
- **Demo account rotation**: Rotate `Academia#2026` on any live hosted demo accounts (`S2` bulk-import default is already removed).
- **HOD self-approval**: **Resolved (2026-12-23):** `PaperService.approve_paper` rejects self-approval (`paper.uploaded_by_id == approver_id`) with `403`.
- **Monitoring RLS indicator**: **Resolved (2026-12-23):** `GovernanceRepository.get_telemetry` inspects `pg_roles` (`rolsuper`, `rolbypassrls`) and `pg_class.relrowsecurity` on PostgreSQL (`Active` vs `Bypassed (BYPASSRLS)` vs `Partial`/`Inactive`).
- **Notifications backend**: **Resolved (2026-12-23):** Added `notifications` table (migration `0010`), `GET /api/v1/notifications`, `POST /api/v1/notifications/read-all`, `PATCH /api/v1/notifications/{id}/read`, and wired `App.tsx` / `AppShell.tsx`.
- **Password-reset flow**: No backend password-reset email/token flow yet (Login modal informs users to contact their School Admin).

---

## Future Implementations (Product Roadmap)

- **Real-Time AI Recommendations (Practice + Live Exam Telemetry)**:
  - *Current behavior*: `StudentAnalyticsService.recommendations` (`backend/app/services/student_analytics.py`) computes `cold_start_rank` + `warm_start_rank` using `ai_engine.recommendations.Recommender` from submitted `ExamAttempt` rows and approved bank questions, served via `GET /api/v1/student/recommendations` (cached 120 s under `cp.STUDENT` and loaded once per snapshot on login/submit). Question Bank practice interactions are not persisted to `ExamAttempt` or streamed into the recommender.
  - *Pending upgrade*: Persist practice-test attempts/interactions, trigger real-time recalculation (or push/WebSocket/SSE updates) on every graded exam or practice submission, and invalidate/refresh `Performance & AI` recommendations immediately without requiring a full page reload.
- **Shared Teacher Workspace (Same School · Same Subject · Same Section)**:
  - Allow teachers belonging to the same `school_id`, teaching the same `subject`, and assigned to the same `section` (e.g., Class 12-A Physics) to collaborate in a shared paper-authoring workspace (co-creating, editing, commenting, and assembling question papers together before submitting to HOD).
  - Requires `section` assignment on `users` / `papers` (or a `teacher_workspaces` / `workspace_members` table) with tenant + subject + section access scoping.
- No password-reset email endpoint or notifications service exists yet; `scripts/seed.py` was removed.
- **Guardrail deviation:** `session_store.py` Redis timeouts are connect 3.0 s / read 2.5 s against remote Valkey.

## Caching (2026-12-23)

Implemented and documented in `docs/architecture/CACHING.md`: Valkey response cache with tag invalidation, ETag revalidation, browser data cache, immutable asset headers, non-blocking first load.

Open or accepted limits (details in CACHING.md section 9):
- A read that loaded old data just before a write can store it just after the write cleared the key; the TTL (30 s – 5 min) bounds it.
- The extraction worker writes to the database directly and does not clear cache entries; teachers see a paper's new status within 30 s.
- Grants that expire by date raise no event; entries that include a granted school's questions live at most 60 s.
- `POST /auth/login` writes an audit entry; the audit cache is TTL-only (20 s) so no cache call sits on the login path. Do not add one.
- Not built: IndexedDB persistence and a service worker (risk of serving stale builds outweighs the gain).
- `frontend/public/_headers` is read by Cloudflare Pages / Netlify only; any other host needs the equivalent rules.

## Production hardening (agent)

Done:
- Password reset: `POST /auth/forgot-password` (generic reply, rate limited per email and IP, scope "reset") and `POST /auth/reset-password` (strength check, single-use token, 30 min TTL, only the SHA-256 of the token is stored in Valkey, audit `auth.password_reset`). Frontend: Forgot Password modal now sends the request; new `ResetPasswordPage` (route `/reset-password` must be registered in `App.tsx`).
- Security headers: CSP and the other headers in `frontend/public/_headers`; the inline `onload` font loader in `index.html` was replaced by a plain stylesheet link; HSTS added by the backend when `ENVIRONMENT == "production"`.
- Pagination: `limit` (default 500, max 1000) / `offset` and an `X-Total-Count` header on `/admin/users`, `/admin/audit-logs`, `/admin/content`, `/teacher/papers`. Responses stay JSON arrays. `/question-bank` was not touched.
- Observability: `X-Request-ID` middleware (also in the 500 body as `request_id`), one structured log line per request, `GET /ready` (database and Valkey, 2 s timeout, 200/503).
- Input limits added to the pydantic schemas (question text, titles/subjects, answers, id lists, CSV size, grading score and remarks).

Still needs the owner:
- Replace `https://YOUR-API-HOST` in the CSP `connect-src` in `frontend/public/_headers`, and set `FRONTEND_URL` on the backend (reset links fall back to the first CORS origin).
- Password reset does not end other sessions: sessions are revoked per session id only, so a per-user revocation (for example a `password_changed_at` check on refresh) needs a change in `session_store.py` / `auth_service.refresh`.
- Resend must have a verified sending domain, or reset emails only reach the account owner (the default sender is the sandbox address).
- The audit-log and content lists are sliced in Python after loading (no SQL `LIMIT`); add repository-level paging if those tables grow large.
- Point the load balancer / uptime check at `/ready` if wanted; `/health` is unchanged.

## Status after the parallel hardening pass (2026-12-23)

**Done:** client stale-while-revalidate cache + prefetch + `/sync` poller; server cache v2 (version counters, `/sync`, one-round-trip bank hits, worker cache clearing); password reset flow; request IDs, `/ready`, CSP + HSTS, input limits, pagination headers; demo seed repaired (`DEMO_PASSWORD`), refreshed e2e spec, CI with vitest, README quick-start; real notifications for every role (fake HOD/Teacher dropdown items removed).

**Still open (need the owner or a design decision):**
- Non-`BYPASSRLS` database role with strict RLS (infrastructure).
- Rotate the shared demo password on hosted demos; rotate the Sentry DSN that was in README history if it is considered private.
- Replace `YOUR-API-HOST` in `frontend/public/_headers`, set `FRONTEND_URL`, verify the CSP in a browser, deploy the headers on the real host.
- Resend needs a verified sending domain for reset emails to reach users other than the account owner.
- Password reset does not end other sessions (needs a per-user session revocation in `session_store.py`).
- Pagination of `/admin/audit-logs`, `/admin/content`, `/teacher/papers` is applied after loading everything; add SQL `LIMIT` in the repositories.
- Pages that load in `useEffect` (UploadPaper, BuildExam, PaperReview, StudentBank) are not on `useApi`, so they do not live-update after a background refresh.
- No paper-delete endpoint (the e2e cleanup leaves an empty paper row); `frontend/playwright.config.ts` has a stale baseURL.
- Access token still in `localStorage`; `session_store.py` timeouts differ from the 0.25 s guardrail (documented).
- Strict examination workflow: planned in `docs/architecture/EXAM_WORKFLOW_PLAN.md`, not started.
- Product features: subjective-answer model and AI grading, adaptive practice, blueprint exam generator, invite onboarding, shared teacher workspace.
