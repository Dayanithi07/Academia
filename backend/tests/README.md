# Backend tests

| suite | where | needs |
|---|---|---|
| Unit / API tests (fakes, in-memory, SQLite) | `tests/test_*.py` | nothing |
| Failure counters | `tests/test_metrics.py` | nothing |
| Row-level security on a real pool | `tests/security/` | `TEST_DATABASE_URL` |
| Exam flow, deadline, sweeper, paper approval | `tests/integration/` | `TEST_DATABASE_URL` |
| AI evaluation harness unit tests | `../ai_engine/evaluation/test_*.py` | nothing |

## Everyday run

```bash
cd backend
.venv/Scripts/python.exe -m pytest tests -q          # Windows venv; use .venv/bin/python on Linux/macOS
```

Without `TEST_DATABASE_URL` the PostgreSQL suites are skipped with a reason (`pytest -rs` shows it).
The tests never use the application `DATABASE_URL`, and nothing here may be pointed at the shared
remote (Aiven) database: `pg_support.py` refuses hosts containing `aiven`, refuses non-local hosts
unless `TEST_DATABASE_ALLOW_REMOTE=1`, and refuses a URL equal to the app's `DATABASE_URL`.

## PostgreSQL suites (no docker-compose)

```bash
# 1. a throwaway pgvector database (any PostgreSQL 16 with the `vector` extension works)
docker run -d --name academia-pg-test -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=academia_test \
    -p 55432:5432 pgvector/pgvector:pg16

# 2. run the suites against it
cd backend
export TEST_DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:55432/academia_test
.venv/bin/python -m pytest tests/security tests/integration -v      # PowerShell: $env:TEST_DATABASE_URL = "..."

# 3. throw it away
docker rm -f academia-pg-test
```

What the fixtures do (`tests/pg_support.py`):

1. Runs `alembic upgrade head` on the throwaway database (a subprocess with `DATABASE_URL` set to it).
2. Creates the role `academia_rls_test` (`NOSUPERUSER NOBYPASSRLS`) and grants it table access. The URL's
   user must be a superuser, as the `postgres` user of the docker image is.
3. Seeds two schools (Alpha, Beta) with users, an approved paper, questions, a Live exam and an attempt.
   Every test that needs more data seeds its own school, so re-running on the same database is fine.
4. Points `app.db.database.get_db(school_id)` at a small pool of the non-bypass role, so the production
   tenant binding (`set_config('app.current_school_id', ...)`) is what is tested, including connection reuse
   with `pool_size=1` and concurrent sessions.
5. Replaces Valkey/Redis with an in-memory fake (autosave, deadline cache, submit lock).

`test_unbound_session_fails_closed` is an expected failure (`xfail`): the RLS policies still contain
`current_setting(...) IS NULL OR ...`, so a session that never binds a school can read every school.
It starts passing (XPASS) when the policies fail closed; then remove the `xfail` marker. It tracks P0-1.

CI runs the same suites in the `postgres-integration` job of `.github/workflows/ci.yml` against a
`pgvector/pgvector:pg16` service container.

## AI evaluation harness

```bash
python -m pytest ai_engine/evaluation -q                 # from the repository root
python -m ai_engine.evaluation.run_all --synthetic --out evaluation_reports   # harness smoke run
```

See `docs/architecture/EVALUATION.md` for the real acceptance procedure. Synthetic results are never
acceptance results; the report says so in a banner.

## Load test and UX plan

* `scripts/k6_exam_submit.js` + `scripts/LOAD_TEST.md`: staging only, never run against the shared DB.
* `docs/architecture/UX_TEST_PLAN.md`: persona scripts for browser-driven UX testing.
