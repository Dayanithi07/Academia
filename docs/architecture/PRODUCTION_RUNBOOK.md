# Production runbook

Preparation document. Nothing here was run against production. Items marked **(unverified)** were written from reading the code or config and have not been executed.

## 1. Architecture and components

| Component | Where | Notes |
|---|---|---|
| API | `backend/` FastAPI, image `infrastructure/docker/backend.Dockerfile` (port 8000) | Imports `ai_engine` (repo root is put on `sys.path` by `app.main`). Health: `/health`, readiness: `/ready` (needs DB and Valkey), metrics: `/metrics`. |
| Worker | `worker/` Celery, image `infrastructure/docker/worker.Dockerfile` | Paper ingestion: OCR, extraction, classification, duplicate detection. Broker and results on Valkey (`REDIS_URL`). |
| Single-image option | root `Dockerfile` + `start.sh` (Hugging Face Space, port 7860) | Runs `alembic upgrade head`, one worker and the API in one container. `start.sh` migrates on every boot: back up first (section 4). |
| Frontend | `frontend/` Vite build, served by Cloudflare Pages | Headers in `frontend/public/_headers`. |
| Database | Managed PostgreSQL 16 with pgvector | Row-level security per school. About 20 connections allowed in total. |
| Cache / sessions / broker | Valkey (Redis protocol), `rediss://` | Logout list, login throttle, exam timers, response cache, Celery. |
| Object storage | Cloudflare R2 | Uploaded papers. |
| Optional | Sentry, Resend or SMTP, Gemini | Errors, email, LLM extraction. |
| Local compose | `docker-compose.yml`, `infrastructure/nginx`, `infrastructure/monitoring/prometheus.yml` | Development only; compose passwords are dev values. |

## 2. Environment variables

Names only, never values. Source: `backend/app/core/config.py` plus `os.getenv` in `worker/` and `ai_engine/`. The pre-deploy check is `scripts/check_production_ready.py`; the API also refuses to start when `ENVIRONMENT=production` and a required item is wrong (`backend/app/core/production_checks.py`).

| Variable | Required in prod | Purpose | Used by |
|---|---|---|---|
| `ENVIRONMENT` | yes (`production`) | Enables production gating (docs off, boot checks) | API |
| `DATABASE_URL` | yes | PostgreSQL URL; `postgres://` is rewritten to asyncpg. Not localhost | API, worker, alembic |
| `REDIS_URL` | yes | Valkey; must be `rediss://` for a remote host | API, worker |
| `REDIS_SSL_CA_CERTS` | no | Custom CA bundle for Valkey TLS in the worker | worker |
| `JWT_SECRET_KEY` | yes | Token signing, 32+ random characters, no placeholder words | API |
| `JWT_ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `REFRESH_TOKEN_EXPIRE_DAYS` | no | Token settings (defaults HS256, 10 min, 7 days) | API |
| `CORS_ORIGINS` | yes | JSON list of the real web origins; no localhost, no `*` | API |
| `FRONTEND_URL` | yes | Public web address used in emailed links | API |
| `R2_ENDPOINT_URL`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` | yes | Paper storage; without them uploads fail | API, worker |
| `SENTRY_DSN` | recommended | Error reporting | API |
| `EMAIL_PROVIDER` (`resend` or `smtp`), `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | recommended | OTP and notification email via Resend | API |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_STARTTLS`, `SMTP_TIMEOUT_SECONDS` | if smtp | Gmail or other SMTP | API |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | recommended | LLM extraction and OCR fallback; without it the rule-based path is used | API, worker |
| `CACHE_ENABLED` | no | Response cache switch (default on) | API |
| `CELERY_BROKER_URL` | no | In config but the worker builds its broker from `REDIS_URL` (read `worker/celery_app.py`) | - |
| `ACADEMIA_CLASSIFIER_REVIEW_THRESHOLD`, `ACADEMIA_ENABLE_PADDLEOCR`, `ACADEMIA_USE_TRANSFORMERS` | no | AI tuning switches | ai_engine |
| `TESSDATA_PREFIX` | no | Tesseract data path if OCR via tesseract is installed | ai_engine |
| `DEMO_PASSWORD` | never in prod | Demo seed only. `scripts/demo_seed.py` refuses to run when `ENVIRONMENT=production` | scripts |
| `VITE_API_BASE_URL` | yes (frontend build) | API base URL baked into the frontend build, includes `/api/v1`. Set in the Cloudflare Pages build settings | frontend |

## 3. First-time setup order

1. Create PostgreSQL (with pgvector), Valkey (TLS), R2 bucket, Sentry project, email provider.
2. Generate a JWT secret outside the repo (for example `python -c "import secrets;print(secrets.token_urlsafe(48))"`) and store all secrets in the host's secret manager.
3. Export the variables in a shell and run `python scripts/check_production_ready.py`. Fix every FAIL.
4. Back up the database, then run migrations (section 4).
5. Deploy the API, then the worker, then the frontend (section 5).
6. Create the first admin through the normal registration and approval flow, not a seed script. **(unverified: check `auth.py` and `registration.py` for how the first admin is bootstrapped)**
7. Run the smoke checklist (section 6).

## 4. Database migrations

1. Take a backup or snapshot first (section 9).
2. `cd backend && alembic upgrade head` with the production `DATABASE_URL` exported.
3. Verify with `alembic current`; it must equal the head revision (`alembic heads`).
4. Rollback: `alembic downgrade -1`. Caveats: data-destroying downgrades lose data, so restore the backup instead when a migration dropped or rewrote columns; downgrade only after the API and worker that need the newer schema are stopped.
5. Never run `scripts/demo_seed.py` or any seed in production.
6. `start.sh` (root image) runs `alembic upgrade head` at every container start: take the backup before deploying that image.
7. **RLS caveat.** The application connects as `avnadmin`, which has `BYPASSRLS`, so row-level security does not protect tenants at the database level today. The real-PostgreSQL test also found policies of the form `... IS NULL OR ...` that allow every school when no school is bound. Plan (needs owner approval, backlog P0-1): create a non-bypass role for the app, make the policies fail closed, run the PostgreSQL integration job (`tests/security`, `tests/integration`) against it, then switch `DATABASE_URL`. Until then tenant isolation relies on application code.

## 5. Deployment

Build from the repository root (the images need `ai_engine`):

- API: `docker build -f infrastructure/docker/backend.Dockerfile -t academia-api .`
- Worker: `docker build -f infrastructure/docker/worker.Dockerfile -t academia-worker .`

Neither build was run here: no Docker daemon was running **(unverified)**. Run them once in CI or on the build host and check the image starts.

Steps:
1. Migrate (section 4).
2. Start the API with the production environment; the boot check lists every problem if one is wrong. `/ready` must return 200.
3. Start the worker with the same `DATABASE_URL`, `REDIS_URL`, R2 and Gemini variables. Keep `sslmode=require` handling in `worker/tasks/ingest_paper.py`. Scale beyond one worker only after re-checking the connection budget (section 8).
4. Frontend: edit `frontend/public/_headers`: replace the single `YOUR-API-HOST` placeholder in `connect-src` with the API origin (no `/api/v1`), set `VITE_API_BASE_URL` in Cloudflare Pages, build with `npm ci && npm run build`, publish `frontend/dist`. `index.html` has only an external module script, so the strict `script-src 'self'` works; styles need `'unsafe-inline'` (React style attributes).
5. Set `FRONTEND_URL` and `CORS_ORIGINS` to the Pages origin.

CI (`.github/workflows/ci.yml`) runs frontend lint/build/vitest, backend tests, PostgreSQL integration tests and Playwright. It also contains an existing `deploy-hf` job that force-pushes a snapshot to a Hugging Face Space on pushes to `main`; it was not changed or run here. The owner should decide whether that is the intended production path.

## 6. Post-deploy smoke checklist

Mark each only after doing it by hand:
- [ ] `GET /health` is 200; `GET /ready` is 200 with database and valkey ok.
- [ ] `/docs` and `/openapi.json` are not reachable.
- [ ] Login as Admin, HOD, Teacher, Student (one account each), then logout; a logged-out token is rejected.
- [ ] Upload a small PDF; the paper reaches review; the worker log shows no storage or extraction failure.
- [ ] Build an exam, publish, take it as a student, submit, teacher evaluates after close.
- [ ] Export a question bank PDF (watermark and "Powered by Academia" footer present).
- [ ] An OTP or notification email arrives; in-app notifications show.
- [ ] `/metrics` is protected from the public internet and scraped by monitoring.
- [ ] Browser console shows no CSP violations.

## 7. Secret rotation

Rotate on schedule and after any suspected leak. Never put secrets in the repo, chat or tickets.
- **JWT secret:** changing it invalidates all tokens: every user must log in again, and exams in progress lose their session (answers already autosaved are kept; plan a quiet window and no open exam).
- **Sentry DSN:** create a new key in Sentry, update the variable, redeploy, disable the old key.
- **Demo passwords:** if a demo seed ever ran against a shared database, change or delete those accounts; do not keep `DEMO_PASSWORD` in production.
- **Valkey:** change the password in the provider, update `REDIS_URL` on API and worker together, restart both. Logout list and throttle counters may reset.
- **R2:** create a new API token, update the three R2 variables on API and worker, verify an upload, then revoke the old token.
- **Database, Resend, SMTP, Gemini:** same pattern: create new, deploy, verify, revoke old.

## 8. Monitoring, alerts and capacity

- **Sentry** (`SENTRY_DSN`): unhandled errors and degraded-dependency events.
- **`/ready`** uptime check every minute from outside; alert on 2 consecutive non-200.
- **`/metrics`** (Prometheus, `infrastructure/monitoring/prometheus.yml`). Metrics from `backend/app/core/metrics.py`: `academia_failures{kind}` (kinds in code: `cache_degraded`, `extraction_failure`, `low_confidence_classification`, `storage_failure`, `sweeper_error`, `task_dispatch_failure`, `unhandled_exception`), gauge `academia_degraded{component}` (1 while valkey, database or r2 is degraded), histogram `academia_classification_confidence`, plus the standard HTTP metrics from the instrumentator. Suggested alerts: any `storage_failure` or `sweeper_error` increase, `academia_degraded == 1` for 5 minutes, rising 5xx rate. Thresholds are suggestions, not tuned.
- **Capacity target:** 5 schools, 1,000 users, 100 concurrent exam takers. The database allows about 20 connections: API pool 5 + 5 overflow (10 per API process), worker 2 + 2 (4), leaving headroom for alembic and psql. Do not run more than one API process plus one worker without recomputing. This target has not been load tested.
- **Load test:** `scripts/LOAD_TEST.md` and `scripts/k6_exam_submit.js`. Staging only, with `CONFIRM_STAGING=yes`; never against production or the shared development database.

## 9. Backups and restore

- Enable automated daily backups and point-in-time recovery at the database provider; take a manual snapshot before every migration.
- R2: enable bucket versioning or a periodic copy to a second bucket **(unverified, provider setting)**.
- Restore drill: restore the snapshot into a new database, point a staging API at it, run `alembic current` and the smoke checklist. Do this once before launch; no restore has been tested.
- Valkey is cache and session state only; losing it logs people out and clears timers' cache but not stored attempts.

## 10. Incident playbooks

**Valkey down.** `/ready` returns 503. Behaviour read from the code, not tested live **(unverified)**: the session store has a cooldown after Redis errors (`session_store.py`), and the login throttle and logout check can be skipped while Valkey is unreachable, i.e. they fail open (owner decision 9 in the backlog is still open). The response cache degrades to direct database reads and sets `academia_degraded`. Celery dispatch fails, so uploads cannot be processed (`task_dispatch_failure`). Action: restore Valkey or fail over, then confirm `/ready`; treat logins during the outage as unthrottled and review auth logs.

**Database down.** `/ready` 503, most API calls 5xx, the sweeper logs errors. Action: provider status, restore or fail over, check connection count (about 20 limit), restart API and worker after recovery.

**R2 down.** Uploads return 503 and no paper row is created (by design). Existing papers' files are unreachable. Action: wait for provider recovery or fix credentials; users retry the upload.

**Outage during an exam.** Attempts and autosaves are in the database; deadlines are absolute timestamps, so the clock keeps running during an outage. The sweeper (every 30 s) finalises attempts past their deadline once the API is back, so students who could not submit are auto-submitted with the last autosaved answers. The student's last unsaved seconds are lost. After a long outage the teacher may need to extend or re-issue the exam; there is no automatic compensation **(unverified: check `exam_service.py` for extension features)**. Idempotent submit keys exist, but a collision between two students gives a 500 (known issue).

## 11. Known limitations (from `MASTER_BACKLOG.md`, "Still open")

- Classifier accuracy about 54% chapter and 50% topic on held-out synthetic data; real accuracy unknown until about 20 labelled papers exist; the syllabus file is a draft needing owner review; the worker needs scikit-learn and joblib (added in `worker.Dockerfile`).
- RLS is not a safety net yet (BYPASSRLS role, policies allow all schools when none is bound); owner approval needed (P0-1).
- `idempotency_key` is globally unique: a collision between students gives a 500.
- Schema changes not done: persisting `source_page`, important flag and priority per question (F-2), question snapshot (P1-8), variants (F-8).
- Missing notifications: exam published, results released, admin decisions on takedowns and registrations.
- PDF: LaTeX such as `$6\ \Omega$` prints as raw text.
- Open items: P0-2 (outage policy), P0-5 to P0-11, E-5 to E-8, F-11, EX-1 to EX-5, AI-3 (real embeddings), AI-5, F-12 (multi-account tabs, pending by the owner), and the owner decisions in Part 6.
- Requirements use `>=` lower bounds only; builds are not reproducible until a lock file exists.
- The Hugging Face deploy job in CI and the root `Dockerfile` target a Space, not a production-grade topology.
