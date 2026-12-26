---
title: Academia
emoji: 👀
colorFrom: red
colorTo: blue
sdk: gradio
sdk_version: 6.34.0
python_version: '3.12'
app_file: app.py
pinned: false
license: mit
short_description: Multi-School Board Examination & Intelligent Question Bank Platform
---

# Academia

Multi-School Board Examination & Intelligent Question Bank Platform for Classes 10 & 12.

- **Backend (`backend/`)**: FastAPI, SQLAlchemy (async), Alembic, PostgreSQL (`pgvector` + Row-Level Security), Valkey/Redis caching & rate limiting
- **Frontend (`frontend/`)**: React, TypeScript, Vite, Tailwind CSS, TanStack Query
- **Worker & AI Engine (`worker/`, `ai_engine/`)**: Celery background ingestion, PDF/OCR extraction, Gemini/regex question splitting, syllabus classification, and semantic duplicate detection

## Key Capabilities

- **Authentication & Onboarding**: Argon2id password hashing, short-lived JWT access tokens + `HttpOnly` refresh cookies, Valkey-backed rate limiting, Resend Email OTP verification (with neutral security notices for existing/pending emails), Admin approval queue, and password reset flow.
- **Paper Ingestion & Two-Stage Approval**: Cloudflare R2 upload → Celery worker extraction → Teacher draft review (version history, word-diff, LaTeX/symbol preview) → HOD review & duplicate resolution (`TeacherReview`, `Keep Only One`, `Accept Unique`) → Admin cross-school grant approval.
- **Examinations & Evaluation**: Exam builder with planned marks, per-question mark overrides, and auto-calculated duration; live exam runner with server-synchronized deadlines, integrity monitoring, and change-driven autosave; 3-step Teacher script correction; Student results with confirmation and appeal workflow.
- **Admin Governance & Observability**: School/user management, CSV bulk import, append-only audit logs with formula-safe CSV export, persistent notifications, Prometheus `/metrics`, `/ready` health probe, and Sentry error tracking.

## Environment

Copy `.env.example` to `.env` and fill in your values; never commit real secrets. Required variables:

- Core: `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET_KEY`, `ENVIRONMENT`, `CORS_ORIGINS`, `FRONTEND_URL`
- Storage & AI: `R2_ENDPOINT_URL`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `GEMINI_API_KEY`
- Email & Monitoring: `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SENTRY_DSN` *(always set `SENTRY_DSN` in server secrets on Render/Railway before building/deploying)*

## Production Stack

- **Backend API**: Render
- **Celery Worker**: Railway / Render (`worker/`)
- **Frontend**: Cloudflare Pages (`frontend/`, security headers in `frontend/public/_headers`)
- **Database & Cache**: Aiven PostgreSQL (`pgvector`) + Aiven Valkey
- **File Storage**: Cloudflare R2

## Production

Before deploying, export the production environment variables (names in the runbook) and run `python scripts/check_production_ready.py`; it prints a pass/warn/fail table and exits non-zero on failures. With `ENVIRONMENT=production` the API also refuses to start on unsafe configuration. Full procedure, migrations, smoke checklist, rotation and incident playbooks: [docs/architecture/PRODUCTION_RUNBOOK.md](docs/architecture/PRODUCTION_RUNBOOK.md). Build the Docker images from the repository root.

## Run locally

```bash
# Backend (http://localhost:8000)
cd backend
python -m venv .venv && .venv/Scripts/python -m pip install -r requirements.txt   # Linux/macOS: .venv/bin/python
PYTHONPATH=".:.." .venv/Scripts/python -m alembic upgrade head
PYTHONPATH=".:.." .venv/Scripts/python -m uvicorn app.main:app --port 8000

# Frontend (http://localhost:3000)
cd frontend && npm ci && npm run dev
```

On Windows, `scripts/start_demo.ps1` does the backend steps plus demo seeding (`-Reset` clears the demo exams).

## Demo data

`scripts/demo_seed.py` is idempotent and creates schools `DPA`, `SXH`, `SVVK`, one Admin/HOD/Teacher/Student
per school (for example `r.verma@sxh.edu.in` teacher, `m.nair@sxh.edu.in` HOD, `a.iyer@sxh.edu.in` student),
10 approved sample questions and 2 live exams in `SXH`. It does not call Gemini or R2 and refuses to run
when `ENVIRONMENT=production`. It writes to whatever database `DATABASE_URL` points at, so check that first.

```bash
cd backend
DEMO_PASSWORD='choose-a-password' PYTHONPATH=".:.." .venv/Scripts/python ../scripts/demo_seed.py --dry-run   # print the plan only
DEMO_PASSWORD='choose-a-password' PYTHONPATH=".:.." .venv/Scripts/python ../scripts/demo_seed.py             # apply
```

If `DEMO_PASSWORD` is unset a random password is generated and printed once.

## Tests

```bash
cd backend  && ENVIRONMENT=development PYTHONPATH=".:.." .venv/Scripts/python -m pytest -q tests
cd frontend && npm run lint && npm run build && npm test --if-present
# End-to-end (needs backend, frontend, seeded demo users, E2E_PASSWORD = the demo password, Gemini key for extraction)
cd frontend && E2E_PASSWORD='...' npx playwright test tests/e2e/exam-workflow.spec.ts
```

CI (`.github/workflows/ci.yml`) runs the same backend and frontend checks and needs no secrets for them.

## Caching

Server response cache, client cache and TTLs are documented in [docs/architecture/CACHING.md](docs/architecture/CACHING.md).

## Local Docker Development

```bash
docker compose up -d postgres redis
docker compose build worker
docker compose up -d worker
```
