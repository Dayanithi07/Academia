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
short_description: Multi-School Board Examination & Intelligent Question Bank P
---

# Academia

Multi-School Board Examination & Intelligent Question Bank Platform.
FastAPI backend (`backend/`), React + Vite frontend (`frontend/`), ingestion worker (`worker/`).

## Environment

Copy `.env.example` to `.env` and fill it in; never commit real values. Variable names:
`DATABASE_URL`, `REDIS_URL`, `JWT_SECRET_KEY`, `CORS_ORIGINS`, `ENVIRONMENT`, `R2_*`,
`GEMINI_API_KEY`, `SENTRY_DSN` (set it on servers so backend and worker error tracking is active).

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
