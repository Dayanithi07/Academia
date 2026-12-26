# Academia — Master Implementation Checklist (Orchestrator Tracker)

> **Orchestrator:** Antigravity | **Worker CLI:** Kilo (`@kilocode/cli` free models) | **Reference:** `docs/architecture/BACKEND_BUILD_PLAN.md`

---

## Completed Foundation
- [x] Monorepo folder structure organized (`frontend/`, `backend/`, `ai_engine/`, `worker/`, `infrastructure/`, `docs/`, `scripts/`)
- [x] Frontend UI (23 role screens, *Nordic Fjord & Slate* theme) built and verified (`npm run lint`, `npm run build` pass)
- [x] `backend/.venv` (63 packages) and lean `worker/.venv` (62 packages) installed via `uv` and import-verified
- [x] `.kilocodeignore`, `.agents/rules/orchestrator.md`, and `.agents/workflows/kilo-worker.md` configured

---

## Phase 0 — Environment & Infrastructure Boot (`COMPLETED`)
- [x] Git repository initialized (`git` available for diff auditing)
- [x] Copy `.env.example` to `.env` with local development secrets
- [x] Prepare `scripts/seed.py` (2 schools: `DPA` & `SXH` + 1 demo user per role `Admin`/`HOD`/`Teacher`/`Student` in each school, password `Academia#2026`)
- [x] `docker compose up -d postgres redis rabbitmq` running cleanly
- [x] `alembic upgrade head` (`0001`, `0002`, `0003` applied to live Aiven PostgreSQL with `pgvector` + `FORCE ROW LEVEL SECURITY`)
- [x] Seeded demo data cleared from Aiven PostgreSQL (`DB_CLEARED`) and `scripts/seed.py` removed
- [x] `backend/.venv` (`pytest` suite passing, `app/main.py` monorepo `sys.path` fixed for `uvicorn`) & `worker/.venv` (`asyncpg` installed, `start.sh` LF line endings)
- [x] `frontend/` (`npm run lint` & `npm run build` passed)

> **Next Orchestrator Onboarding Note:**
> Phases 1–6 have code on disk and `mockData.ts`/`mockApi.ts` have been removed.
> **Current backlog and remaining items are tracked in `docs/architecture/MASTER_BACKLOG.md` and `docs/architecture/DEFECT_REGISTER.md`.** Each closed row needs a regression test.
>
> Do not treat the old "wire the frontend and deploy" list as the current queue. Deploy and the root image are themselves defects (C6, C7). Re-verify C7 against `.github/workflows/ci.yml` before editing it: this tree already puts `HF_TOKEN` in the Space push URL and already has a root `README.md` with Space YAML.

---

## Phase 1 — Database Models, Alembic & PostgreSQL RLS (`COMPLETED`)
*(Implemented via Kilo `kilo/nvidia/nemotron-3.5-super-vl:free` & verified `alembic heads -> 0001 (head)`)*
- [x] Initialize `backend/alembic.ini` and async `backend/alembic/env.py`
- [x] Create `backend/app/models/school.py` (`School`, board, classes `[10, 12]`, status)
- [x] Create `backend/app/models/user.py` (`User`, role enum, `school_id` FK, `password_hash`, status)
- [x] Create `backend/app/models/governance.py` (`ContentGrant`, `TakedownRequest`)
- [x] Create `backend/app/models/question_bank.py` (`Paper`, `Question` w/ `Vector(384)`, `DuplicateFlag`)
- [x] Create `backend/app/models/exam.py` (`Exam`, `ExamAttempt` w/ `idempotency_key`, append-only `AuditLog`)
- [x] Create initial Alembic migration `0001_initial_schema_and_rls.py` (`vector` extension, indexes, RLS policies + `content_grants` read-only exception + append-only `audit_logs` trigger)
- [x] Verify `alembic upgrade head` against Aiven PostgreSQL (`0001`–`0003` applied with `pgvector` + `FORCE ROW LEVEL SECURITY`)

---

## Phase 2 — Auth, RBAC & Admin Governance APIs (`COMPLETED`)
*(Verified `import app.main` → `PHASE2_OK`; strict `endpoints -> services -> repositories -> models` with no `crud/`)*
- [x] Create `backend/app/dependencies/auth.py` (`get_current_user`, `require_roles`, RLS-scoped `get_tenant_db`)
- [x] Create `backend/app/schemas/auth.py` and `admin.py`
- [x] Create `backend/app/repositories/` (`school_repo.py`, `user_repo.py`, `governance_repo.py`)
- [x] Create `backend/app/services/` (`auth_service.py`, `audit_service.py`, `admin_service.py`)
- [x] Create `backend/app/api/v1/endpoints/auth.py` (`/login`, `/refresh`, `/logout`)
- [x] Create `backend/app/api/v1/endpoints/admin.py` (5-school cap, 1,000-user cap, CSV bulk import, cross-school grants, takedown resolution, audit logs + CSV export)
- [x] Wire routers into `backend/app/api/v1/router.py`

---

## Phase 3 — Paper Upload (R2), Teacher Corrections & HOD Workflow (`COMPLETED`)
- [x] Create `backend/app/services/storage_r2.py` (magic-byte check via `python-magic`, 25 MB limit, `boto3` R2 client)
- [x] Create `backend/app/services/celery_dispatch.py`
- [x] Create `backend/app/schemas/paper.py`, `repositories/paper_repo.py`, `services/paper_service.py`
- [x] Create `backend/app/api/v1/endpoints/teacher_papers.py` (upload, list, review/edit extracted questions, add missing, submit/resubmit)
- [x] Create `backend/app/api/v1/endpoints/hod.py` (submissions queue, approve/reject with feedback, duplicate review `Retained`/`Flagged`)
- [x] Create `backend/app/api/v1/endpoints/question_bank.py` (approved-only + active-grant bank browser + takedown requests)

---

## Phase 4 — Board-Pattern Exam Engine, Timer, Autosave & Evaluation (`COMPLETED`)
- [x] Create `backend/app/services/exam_timer.py` (Valkey/Redis server deadlines, autosave buffer, submission lock)
- [x] Create `backend/app/schemas/exam.py`, `repositories/exam_repo.py`, `services/exam_service.py`
- [x] Create `backend/app/api/v1/endpoints/teacher_exams.py` (auto-assemble by marks/chapter weightage, publish, grade subjective scripts, finalize results)
- [x] Create `backend/app/api/v1/endpoints/student_exams.py` (assigned exams, start [strip answer keys!], autosave, idempotent submit + objective auto-scoring, attempt results)

---

## Phase 5 — AI/ML Engine, Worker Pipeline & Analytics (`COMPLETED`)
- [x] `ai_engine/document_processing/extractor.py` (`import pymupdf` + OCR scan fallback)
- [x] `ai_engine/question_extraction/splitter.py` (`Regex` splitter + `google-genai` fallback)
- [x] `ai_engine/classification/classifier.py` (Logistic Regression syllabus tagging + confidence)
- [x] `ai_engine/duplicate_detection/detector.py` (Sentence Transformers + `pgvector` cosine similarity flagging)
- [x] `ai_engine/recommendations/recommender.py` (cold-start syllabus + warm-start weak-topic ranker with reasons)
- [x] Wire `worker/tasks/ingest_paper.py` to execute pipeline and persist questions + `DuplicateFlag` pairs
- [x] Create `backend/app/api/v1/endpoints/student_analytics.py` & `hod_reports.py`

---

## Phase 6 — Frontend Hardening, API Integration & Acceptance Verification (`IN PROGRESS`)
- [x] Frontend Hardening:
  - [x] Add `<RequireRole>` guards in `frontend/src/App.tsx`
  - [x] Gate demo portal switcher in `frontend/src/components/layout/AppShell.tsx` and add Student search branch
  - [x] Fix `frontend/src/pages/student/StudentLiveExamPage.tsx` server deadline auto-submit & `notVisitedCount`
  - [x] Replaced `mockApi.ts` / `mockData.ts` with `apiClient.ts` + TanStack Query (`mockApi.ts` deleted; 0 references remaining)
- [x] Observability (`backend/app/main.py`): Prometheus `/metrics` + Sentry SDK
- [ ] Security & Integration Tests (`backend/tests/`): verify live Aiven `FORCE ROW LEVEL SECURITY` cross-school isolation, `content_grants`, HOD approval workflow, and timer/autosave/retry recovery
- [ ] AI Evaluation (`ai_engine/evaluation/`): run `evaluate_pipeline.py` on `>= 20` labeled papers (`>= 85%` separation, `>= 80%` subject/chapter accuracy, duplicate precision/recall)
- [ ] Load Testing (`scripts/k6_exam_submit.js`): **100 concurrent exam submissions** without failure
- [x] Playwright E2E (`frontend/playwright.config.ts` & `frontend/tests/e2e/smoke.spec.ts`) passing (`1 passed`) + `.github/workflows/ci.yml` updated
- [ ] Deploy Backend + Worker to a $0 Python/Docker host (Render / Koyeb / Fly.io / Oracle Cloud Always Free — replacing Hugging Face Spaces)
- [ ] Deploy Frontend to Cloudflare Pages (`VITE_API_BASE_URL` pointing to the deployed backend URL)

---

## Production DB & Deployment Pending Progress
1. **Production DB (Aiven PostgreSQL + Aiven Valkey):**
   - [x] `alembic upgrade head` (`0001`–`0003`) applied to Aiven PostgreSQL (`pgvector` + `FORCE ROW LEVEL SECURITY`).
   - [x] Seeded demo data cleared (`DB_CLEARED`) and `scripts/seed.py` removed.
   - [ ] Run live integration tests against Aiven PostgreSQL to verify `FORCE ROW LEVEL SECURITY` cross-school isolation and `content_grants` read-only access.
   - [ ] Verify Aiven connection pool budget under load (`5+5` FastAPI + `2+2` Celery <= `20` Aiven free-tier connections).
2. **Frontend → Backend Integration:**
   - [x] Replaced `mockApi.ts` calls in `frontend/src/` with `apiClient.ts` + TanStack Query (`mockApi.ts` and `mockData.ts` deleted).
3. **Go-Live Deployment:**
   - [ ] Select and deploy Backend + Worker container (`Dockerfile`, `start.sh`) to a $0 Python/Docker host (Convex is incompatible as it only runs JS/TS) with `DATABASE_URL`, `REDIS_URL`, `R2_*`, `GEMINI_API_KEY`, `JWT_SECRET_KEY`, and `SENTRY_DSN` (`<your Sentry DSN, set as a server secret>`) configured.
   - [ ] Deploy `frontend/dist` to **Cloudflare Pages** with `VITE_API_BASE_URL` pointing to the backend URL, then update `CORS_ORIGINS` on the backend.
   - [ ] Run `k6 run scripts/k6_exam_submit.js` (100-VU exam submit test) against staging/production.
4. **Secrets hygiene (Sentry DSN was committed earlier and is in git history on `origin/main` and `origin/development`):**
   - [ ] In Sentry (Project Settings → Client Keys), create a new key and **disable or delete the old one**. Replacing the value in `.env` alone does not revoke it.
   - [ ] Put the new `SENTRY_DSN` in local `.env` (git-ignored) and in the secret settings of every host that runs the backend and worker (and CI, if used). Never commit it to a file.
   - [ ] Confirm `.env.example` holds only placeholders.
   - [ ] After the old key is revoked, no history rewrite or force-push is needed.
   - [ ] If the secret scanner still flags `backend/tests/test_demo_seed.py` in older commits, add an allowlist entry for that file.
