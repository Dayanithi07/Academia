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
| A3 | Low | `AdminUsersPage.tsx` | `lastLogin` column previously rendered `'—'` because `UserOut` lacked `last_login_at`. | **Resolved (2026-12-23):** Added `last_login_at` to `User` (migration `0008_add_user_last_login_at.py`) and `UserOut`; `AdminUsersPage` reads and formats `last_login_at` from `GET`/`POST`/`PATCH` `/api/v1/admin/users`. |
