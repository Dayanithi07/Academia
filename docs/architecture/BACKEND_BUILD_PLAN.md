# Academia — Backend & AI Multi-Agent Build Plan (Orchestrator Runbook)

> **Purpose:** Self-contained orchestration playbook for building, integrating, and verifying the complete **Academia** backend (`backend/`), AI engine (`ai_engine/`), Celery worker (`worker/`), and test suite using **Codex**, **Kilo Code**, and **Cline** under an Orchestrator agent.
>
> **Current queue:** `docs/architecture/DEFECT_REGISTER.md`. The phase checklists below describe what was built. They do not clear the open auth, exam, tenant, ingest, image, and deploy defects.

---

## 1. Current Verified Workspace State

- **Frontend (`Academia/frontend/`):** Complete 23-screen React + Vite + TypeScript + Tailwind CSS UI (*Nordic Fjord & Slate*), currently wired to `src/services/mockApi.ts` and `src/data/mockData.ts`. `npm run lint` and `npm run build` pass.
- **Backend Scaffold (`Academia/backend/`):**
  - Existing files: `app/main.py`, `app/core/config.py`, `app/core/security.py` (Argon2 + JWT helpers), `app/db/database.py` (async SQLAlchemy engine + `app.current_school_id` RLS hook), `app/api/v1/router.py`, `requirements.txt`, `alembic/README.md`.
  - Virtualenv: `backend/.venv` (Python 3.11.9, 63 packages installed via `uv`).
- **Worker & AI Engine (`Academia/worker/`, `Academia/ai_engine/`):**
  - Existing files: `worker/celery_app.py`, `worker/tasks/ingest_paper.py`, `worker/requirements.txt` (lean local deps), `worker/requirements-ml.txt` (heavy Docker/ML deps), `ai_engine/pipelines/__init__.py`, `ai_engine/evaluation/README.md`.
  - Virtualenv: `worker/.venv` (Python 3.11.9, 62 lean packages installed via `uv`).
- **Infrastructure (`Academia/infrastructure/` & root):**
  - Single `docker-compose.yml` (`pgvector:pg16`, `redis:7-alpine`, `rabbitmq:3-management-alpine`, `backend`, `worker`, `nginx`).
  - `infrastructure/docker/backend.Dockerfile`, `infrastructure/docker/worker.Dockerfile`, `infrastructure/nginx/nginx.conf`, `infrastructure/monitoring/prometheus.yml`, `scripts/k6_exam_submit.js`.

---

## 2. Multi-Agent Orchestration Strategy & Model Assignment

### Role Assignment
| Agent | Recommended Models | Best Assigned Work |
| :--- | :--- | :--- |
| **Orchestrator (Main Planner)** | Primary reasoning agent | Writes scoped task briefs, enforces API/RLS contracts, reviews diffs, runs `alembic` / `pytest` / `tsc`, tracks phase sign-off. |
| **Codex** | OpenAI Codex | Clean standalone Python modules: SQLAlchemy ORM models, Pydantic v2 schemas, Alembic migrations, `pytest` RLS/workflow suites, `k6`/`Locust` scripts. |
| **Kilo Code** | **Code:** `DeepSeek V4.1 Flash` (or `:free`)<br>**Plan/Debug:** `NVIDIA Nemotron 3.5 Super VL` (or `:free`)<br>**SQL/Data Heavy:** `Particle AI: Particle-1` | Multi-file wiring & terminal loops: FastAPI endpoints → services → repositories, Redis live exam timers/autosave, Celery dispatch, running & fixing `pytest`. |
| **Cline** | `openrouter/free` / `Qwen Coder` / `DeepSeek` | Parallel boilerplate & AI pipelines: `ai_engine/` (`PyMuPDF` + `OCR` + `Regex` + `Gemini` + `Logistic Regression` + `pgvector` + recommender) and frontend API client wiring. |

### Non-Negotiable Guardrails
1. **Strict Backend Layering:** `api/v1/endpoints/` → `services/` (business logic) → `repositories/` (SQLAlchemy + RLS queries) → `models/`. **Do NOT add a `crud/` folder.**
2. **One Task = One Folder Scope:** Never assign two coding agents to the same directory concurrently.
3. **New Chat Per Task:** Start a fresh agent session for every sub-task to avoid re-sending 50K+ stale history tokens.
4. **Free-Tier Secret Safety:** Never expose `.env`, real API keys, or PII to `:free` routed models—enforce `.kilocodeignore` and `.clineignore`.
5. **Security Invariants (FSD/NFR):**
   - Max **5 schools**, **1,000 users**, **100 concurrent exam takers**.
   - **PostgreSQL RLS** enforces school isolation; **explicit, time-bound, read-only `ContentGrant`** is the only cross-school exception.
   - **Never auto-delete** duplicate questions—flag for HOD review only.
   - **Never send answer keys or model answers** to the student browser during a live exam.
   - **Validate file signatures (magic bytes) and 25 MB max size** before storing uploads in Cloudflare R2.

---

## 3. Sequential Build Roadmap (Phases 0–6)

### Phase 0: Local Infrastructure & Agent Guardrails
- **Owner:** Orchestrator
- **Actions:**
  1. Create `Academia/.kilocodeignore` and `Academia/.clineignore` ignoring `.env`, `frontend/node_modules/`, `frontend/dist/`, `backend/.venv/`, `worker/.venv/`, `docs/workflows/stitch-design/`.
  2. Copy `Academia/.env.example` → `Academia/.env` for local dev (`DATABASE_URL`, `REDIS_URL`, `CELERY_BROKER_URL`, `JWT_SECRET_KEY`).
  3. Start local backing services: `docker compose up -d postgres redis rabbitmq`.
- **Exit Criteria:** `postgres` (`pgvector`), `redis`, and `rabbitmq` healthy on ports `5432`, `6379`, `5672`.

---

### Phase 1: Database Models, Alembic Migrations & PostgreSQL RLS
- **Best Agent:** Codex (or Kilo Code w/ `Particle-1` / `:free`)
- **Target Files (`Academia/backend/`):**
  - `alembic.ini`, `alembic/env.py` (async SQLAlchemy reading `settings.DATABASE_URL`)
  - `app/models/school.py`: `School` (`id`, `name`, `code` unique, `board`, `classes`, `status`, `created_at`)
  - `app/models/user.py`: `User` (`id`, `school_id` FK, `name`, `email` unique, `password_hash`, `role` [`Admin`|`HOD`|`Teacher`|`Student`], `status`, `last_login`)
  - `app/models/governance.py`: `ContentGrant` (`source_school_id`, `target_school_id`, `resource_title`, `granted_by_id`, `expires_at`, `active`), `TakedownRequest`, `AuditLog` (append-only)
  - `app/models/question_bank.py`: `Paper` (`school_id`, `board`, `class_level`, `subject`, `chapter`, `topic`, `resource_type`, `year`, `r2_key`, `file_size`, `uploaded_by_id`, `status` [`Draft`|`Submitted`|`Approved`|`Rejected`], `hod_feedback`, `reviewed_by_id`), `Question` (`paper_id`, `school_id`, `q_number`, `stem`, `options` JSONB, `correct_option`, `model_answer`, `marks`, `source_ref`, `board`, `class_level`, `subject`, `chapter`, `topic`, `difficulty`, `extraction_confidence`, `classification_confidence`, `status`, `is_pyq`, `is_important`, `embedding Vector(384)`), `DuplicateFlag` (`source_question_id`, `candidate_question_id`, `similarity_score`, `resolution` [`Pending`|`Retained`|`Flagged`], `resolved_by_id`)
  - `app/models/exam.py`: `Exam`, `ExamSection`, `ExamQuestion`, `ExamAttempt` (`exam_id`, `student_id`, `school_id`, `started_at`, `server_deadline`, `submitted_at`, `objective_score`, `subjective_score`, `total_score`, `status`, `idempotency_key`), `AttemptAnswer` (`attempt_id`, `question_id`, `selected_option`, `subjective_text`, `marked_for_review`, `marks_awarded`, `teacher_remarks`)
  - `alembic/versions/0001_initial_schema_and_rls.py`: creates `vector` extension, tables, indexes (`school_id`, `status`, `subject`/`chapter`, vector index on `questions.embedding`), and **PostgreSQL RLS policies** enforcing `school_id = current_setting('app.current_school_id', true)::uuid` + read-only `ContentGrant` exception.
- **Verification:** `alembic upgrade head` succeeds; RLS policies verified via `\d+` or SQL query.

---

### Phase 2: Auth, RBAC & Multi-School Governance APIs
- **Best Agent:** Kilo Code (`DeepSeek V4.1 Flash` / `:free`)
- **Target Files (`Academia/backend/app/`):**
  - `dependencies/auth.py`: `get_current_user`, `require_roles(...)`, `get_tenant_db` (binds `app.current_school_id` in PostgreSQL session)
  - `schemas/auth.py`, `schemas/admin.py`
  - `repositories/school_repo.py`, `repositories/user_repo.py`, `repositories/governance_repo.py`
  - `services/auth_service.py`, `services/audit_service.py`, `services/admin_service.py`
  - `api/v1/endpoints/auth.py`, `api/v1/endpoints/admin.py` (wired in `api/v1/router.py`)
- **Endpoints:**
  - `POST /api/v1/auth/login`, `/refresh`, `/logout` (Argon2 + 10-min JWT + refresh token)
  - `GET/POST/PATCH /api/v1/admin/schools` (enforces 5-school cap)
  - `GET/POST/PATCH /api/v1/admin/users`, `POST /api/v1/admin/users/bulk-import` (enforces 1,000-user cap)
  - `GET/POST/DELETE /api/v1/admin/grants` (cross-school read-only grant + `GRANT_CREATE`/`GRANT_REVOKE` audit log)
  - `GET /api/v1/admin/takedowns`, `POST /api/v1/admin/takedowns/{id}/resolve`
  - `GET /api/v1/admin/audit-logs` (with filters + CSV export)
- **Verification:** Register school/user, test login + JWT refresh + role rejection (`403`) + 6th school rejection.

---

### Phase 3: Paper Upload (R2), Teacher Correction & HOD Approval Workflow
- **Best Agent:** Kilo Code (`DeepSeek V4.1 Flash`) + Codex (`storage_r2.py` & schemas)
- **Target Files (`Academia/backend/app/`):**
  - `services/storage_r2.py`: magic-byte validation (`python-magic`), 25 MB limit, `boto3` private R2 upload/presigned read
  - `services/celery_dispatch.py`: dispatches `process_uploaded_paper` to RabbitMQ
  - `schemas/paper.py`, `repositories/paper_repo.py`, `services/paper_service.py`
  - `api/v1/endpoints/teacher_papers.py`, `hod.py`, `question_bank.py`
- **Endpoints:**
  - **Teacher:** `POST /teacher/papers/upload`, `GET /teacher/papers`, `GET /teacher/papers/{id}`, `PATCH /teacher/questions/{id}`, `POST /teacher/papers/{id}/questions` (add missing), `POST /teacher/papers/{id}/submit` (and resubmit after rejection)
  - **HOD:** `GET /hod/submissions`, `POST /hod/papers/{id}/approve` (publishes questions to `Approved`), `POST /hod/papers/{id}/reject` (requires feedback), `GET /hod/duplicates`, `POST /hod/duplicates/{id}/resolve` (`Retained` vs `Flagged` — never auto-delete)
  - **Question Bank:** `GET /question-bank` (returns `Approved` questions from user's school + active `ContentGrant` schools, filtered by board/class/subject/chapter/topic/difficulty/PYQ/important) + `POST /question-bank/{id}/takedown-request`
- **Verification:** Upload rejects spoofed `.exe` renamed to `.pdf`; `Draft → Submitted → Rejected → Resubmitted → Approved` updates bank visibility cleanly.

---

### Phase 4: Board-Pattern Exam Engine, Server Timer, Autosave & Evaluation
- **Best Agent:** Kilo Code (`Particle-1` or `DeepSeek V4.1 Flash`)
- **Target Files (`Academia/backend/app/`):**
  - `services/exam_timer.py`: Redis server deadline keys, autosave buffer, and idempotency locks
  - `schemas/exam.py`, `repositories/exam_repo.py`, `services/exam_service.py`
  - `api/v1/endpoints/teacher_exams.py`, `student_exams.py`
- **Endpoints:**
  - **Teacher:** `POST /teacher/exams/auto-assemble` (by marks & chapter weightage), `POST /teacher/exams` (save/publish), `GET /teacher/exams/{id}/scripts`, `PATCH /teacher/exams/{id}/scripts/{attempt_id}/grade`, `POST /teacher/exams/{id}/finalize`
  - **Student:** `GET /student/exams`, `POST /student/exams/{id}/start` (computes & locks `server_deadline`; strips answer keys!), `PUT /student/exams/{id}/autosave`, `POST /student/exams/{id}/submit` (idempotent + auto-scores objective questions), `GET /student/results`
- **Verification:** Confirm live exam response never leaks `correct_option`/`model_answer`; verify duplicate submit returns existing attempt cleanly; verify expired server deadline auto-submits.

---

### Phase 5: AI/ML Engine, Celery Pipeline & Explainable Analytics
- **Best Agent:** Cline (`openrouter/free` / `DeepSeek`) for `ai_engine/` + Codex for `recommendations/` & `reports`
- **Target Files (`Academia/ai_engine/`, `Academia/worker/`, `Academia/backend/`):**
  - `ai_engine/document_processing/extractor.py`: `pymupdf` digital PDF extraction + `Tesseract`/`PaddleOCR` fallback for scans
  - `ai_engine/question_extraction/splitter.py`: `Regex` question splitter + `google-genai` fallback returning `{text, number, marks, source_ref, confidence}`
  - `ai_engine/classification/classifier.py`: `Logistic Regression` syllabus classifier + confidence (with clean fallback if `.joblib` artifacts not trained yet)
  - `ai_engine/duplicate_detection/detector.py`: `Sentence Transformers` + `pgvector` cosine similarity check → creates `DuplicateFlag` rows
  - `ai_engine/recommendations/recommender.py`: cold-start syllabus ranker + warm-start weak-topic ranker returning ranked `question_ids` + explanation reasons
  - `worker/tasks/ingest_paper.py`: wires full pipeline (`Upload job → structured questions, confidence, duplicate IDs`) with Celery retry on transient failure
  - `backend/app/api/v1/endpoints/student_analytics.py` (`GET /student/performance`, `GET /student/recommendations`) & `hod_reports.py` (`GET /hod/reports`, CSV export)

---

### Phase 6: Observability, Pytest Security Suite, AI Eval & 100-VU Load Tests
- **Best Agent:** Codex + Orchestrator verification
- **Target Files:**
  - `backend/app/main.py`: add `prometheus-fastapi-instrumentator` (`/metrics`) and `sentry-sdk`
  - `backend/tests/security/test_rls_isolation.py`: proves School A cannot read School B without active `ContentGrant`, and revocation blocks immediately
  - `backend/tests/integration/test_hod_workflow.py` & `test_exam_timer_retry.py`
  - `scripts/k6_exam_submit.js` & `scripts/locust_exam_load.py`: simulates **100 concurrent students** logging in, autosaving, and submitting simultaneously
  - `ai_engine/evaluation/evaluate_pipeline.py`: scores `≥ 20` labeled papers against **≥ 85% question separation**, **≥ 80% subject/chapter accuracy**, and duplicate **precision/recall**
  - `.github/workflows/ci.yml`: automated `tsc --noEmit`, `vite build`, `pytest`, and Docker build checks
- **Frontend Integration (Final Wire-Up):** Replace `mockApi.ts` calls in `Academia/frontend/src/` with FastAPI client + TanStack Query, add `<RequireRole>` guards in `App.tsx`, and fix `StudentLiveExamPage.tsx` deadline auto-submit.

---

## 4. Orchestrator Task Brief Templates (Copy-Paste to Coding Agents)

### Template A — Phase 1 (Database, Models & RLS → Codex / Kilo)
```text
Work strictly inside `Academia/backend/`. Do NOT edit `frontend/`, `worker/`, or `ai_engine/`.
Read `backend/app/db/database.py`, `backend/app/core/config.py`, and `frontend/src/types/academia.ts` first.
Implement Phase 1:
1. Add `alembic.ini` and async `alembic/env.py` using `settings.DATABASE_URL`.
2. Create SQLAlchemy 2.0 models in `app/models/` (`school.py`, `user.py`, `governance.py`, `question_bank.py`, `exam.py`) matching our schema spec (including pgvector `Vector(384)` on `Question.embedding` and `idempotency_key` on `ExamAttempt`).
3. Create `alembic/versions/0001_initial_schema_and_rls.py` enabling `vector`, creating indexes, and applying PostgreSQL RLS policies using `current_setting('app.current_school_id', true)` with read-only `content_grants` exceptions.
Do not add a `crud/` folder. Stop after creating models and the initial migration.
```

### Template B — Phase 2 (Auth & Admin APIs → Kilo Code)
```text
Work strictly inside `Academia/backend/`. Read `app/core/security.py`, `app/db/database.py`, and `app/models/`.
Implement Phase 2 using `api/v1/endpoints/ -> services/ -> repositories/ -> models/`:
1. `app/dependencies/auth.py`: JWT verification, `require_roles(...)`, and RLS-bound DB session dependency.
2. `app/schemas/auth.py` and `admin.py`.
3. `app/repositories/` (`school_repo.py`, `user_repo.py`, `governance_repo.py`) and `app/services/` (`auth_service.py`, `audit_service.py`, `admin_service.py`).
4. `app/api/v1/endpoints/auth.py` and `admin.py` registered in `app/api/v1/router.py`.
Enforce 5-school cap, 1,000-user cap, immutable audit logs, and cross-school grant validation (`source_school_id != target_school_id`).
```

### Template C — Phase 3 (Upload R2, Teacher & HOD Workflow → Kilo Code)
```text
Work strictly inside `Academia/backend/`. Read `app/models/question_bank.py` and `app/core/config.py`.
Implement Phase 3:
1. `app/services/storage_r2.py` (magic-byte check via python-magic, <=25MB limit, boto3 R2 upload).
2. `app/services/celery_dispatch.py` (enqueue `ingest_paper` job).
3. `repositories/paper_repo.py`, `services/paper_service.py`, `schemas/paper.py`.
4. Endpoints `teacher_papers.py`, `hod.py`, and `question_bank.py` enforcing `Draft -> Submitted -> Approved/Rejected`, resubmission, duplicate resolution (`Retained`/`Flagged`, never auto-delete), and approved-only bank filtering.
```

### Template D — Phase 4 (Exam Engine, Timer, Autosave & Scoring → Kilo Code)
```text
Work strictly inside `Academia/backend/`. Read `app/models/exam.py` and `app/core/config.py`.
Implement Phase 4:
1. `app/services/exam_timer.py` using Redis for server deadlines, autosave caching, and submission locks.
2. `repositories/exam_repo.py`, `services/exam_service.py`, `schemas/exam.py`, and endpoints `teacher_exams.py` + `student_exams.py`.
CRITICAL: Live exam responses MUST strip `correct_option` and `model_answer`. `POST /student/exams/{id}/submit` MUST be idempotent and enforce server deadline + objective auto-scoring.
```

### Template E — Phase 5 (AI Engine & Worker Pipeline → Cline / Codex)
```text
Work inside `Academia/ai_engine/` and `Academia/worker/` (plus analytics endpoints in `backend/app/api/v1/endpoints/`).
Implement:
1. `ai_engine/document_processing/extractor.py` (`import pymupdf` + OCR fallback).
2. `ai_engine/question_extraction/splitter.py` (Regex + `google-genai` fallback).
3. `ai_engine/classification/classifier.py`, `duplicate_detection/detector.py`, `recommendations/recommender.py`.
4. Wire `worker/tasks/ingest_paper.py` to persist extracted questions, confidence scores, and `DuplicateFlag` entries without auto-deleting.
5. Add `student_analytics.py` and `hod_reports.py` endpoints in `backend/`.
```

---

## 5. Final Sign-Off Checklist (Orchestrator Gate)
- [ ] `alembic upgrade head` applies cleanly on fresh `pgvector:pg16` database.
- [ ] `pytest backend/tests/security/test_rls_isolation.py` passes (0 cross-school leaks).
- [ ] `pytest backend/tests/integration/` passes (HOD workflow + autosave/deadline/idempotent submit).
- [ ] AI evaluation on `≥ 20` labeled papers achieves `≥ 85%` question separation and `≥ 80%` subject/chapter accuracy with precision/recall logged.
- [ ] `k6` / `Locust` 100-VU concurrent exam submission test passes with `0%` failed requests.
- [ ] Frontend `npm run lint` (`tsc --noEmit`) & `npm run build` pass against live FastAPI endpoints.
