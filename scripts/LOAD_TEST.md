# Exam-rush load test (P2-4)

`scripts/k6_exam_submit.js` simulates a class sitting one exam: every student logs in, starts the
attempt, autosaves a few times, waits at a barrier, then they all submit at the same moment. Each
submit is repeated once with the same idempotency key.

## Read this first

* **STAGING ONLY.** The test writes attempts, autosave state and submissions. Never run it against the
  shared dev database (Aiven), production, or any database holding real data. The script refuses to
  start without `CONFIRM_STAGING=yes` and rejects obviously shared hostnames.
* The login endpoint is throttled per IP and email. 100 logins from one machine may hit it. On staging
  raise or disable the login throttle for the test window, or spread load generators across IPs.
  Do not weaken throttling on any shared environment.

## Connection budget

The managed Postgres allows about 20 connections in total. Budget:

| consumer | pool | connections |
|---|---|---|
| API (`pool_size=5`, `max_overflow=5`) | 5 + 5 | up to 10 per API process |
| worker (`2 + 2`) | 2 + 2 | up to 4 |
| alembic, psql, headroom | | the rest |

One API process plus one worker already use up to 14. Do not run more than one API replica against a
20-connection database during this test, and expect `QueuePool limit` timeouts (503/500 and
`http_req_failed`) if 100 simultaneous submits queue behind 10 connections. That is a finding to
record, not a script bug. Put PgBouncer (transaction mode) in front, or raise the limit, and re-run.

## Prerequisites

1. A throwaway PostgreSQL (e.g. `pgvector/pgvector:pg16` in Docker, see `backend/tests/README.md`)
   migrated with `alembic upgrade head`, plus Redis/Valkey, and the API pointed at them
   (`DATABASE_URL`, `REDIS_URL`) on a host that is reachable from k6.
2. One school, one Teacher, one **Live** exam with questions, and 100 Student accounts in that
   school. Create them on the throwaway DB only. Example using the app's own hashing (run with the
   throwaway `DATABASE_URL` exported in your shell; do not commit the output):

   ```python
   # create_load_students.py  (run from backend/, venv active)
   import asyncio, json, uuid
   from app.db.database import AsyncSessionLocal
   from app.models.user import User
   from app.core.security import hash_password

   SCHOOL_ID = uuid.UUID("<school uuid on the throwaway db>")
   async def main():
       creds = []
       async with AsyncSessionLocal() as db:
           for i in range(100):
               email, pw = f"load{i:03d}@example.test", f"Load-{uuid.uuid4().hex[:12]}"
               db.add(User(name=f"Load Student {i}", email=email, school_id=SCHOOL_ID, role="Student",
                           password_hash=hash_password(pw), status="Active"))
               creds.append({"email": email, "password": pw})
           await db.commit()
       json.dump(creds, open("students.json", "w"))
   asyncio.run(main())
   ```
3. `students.json`: `[{"email": "...", "password": "..."}, ...]` with at least `TARGET_VUS` entries.
4. [k6](https://k6.io/docs/get-started/installation/) installed.

## Run

```bash
k6 run \
  -e API_BASE_URL=https://staging.example.org \
  -e EXAM_ID=<live exam uuid> \
  -e STUDENTS_FILE=./students.json \
  -e CONFIRM_STAGING=yes \
  scripts/k6_exam_submit.js
```

Optional: `TARGET_VUS` (100), `RAMP_SECONDS` (60), `BARRIER_GRACE_SECONDS` (20), `AUTOSAVES` (3),
`P95_MS` (1500). The exam duration must be longer than ramp + barrier (about 2 minutes).

## What passes

| threshold | meaning |
|---|---|
| `http_req_failed < 1%` | no 5xx/timeouts under load |
| `http_req_duration p(95) < P95_MS`; submit p95 < 2x | latency budget |
| `submit_ok == 100%` | every first submit returned 200 and status `Submitted` |
| `submit_retry_same == 100%` | the retry with the same key returned 200 and the same attempt id |
| `flow_errors == 0` | no login/start/autosave failures |

A VU runs one attempt (a student cannot retake an exam); extra iterations idle. To re-run, reset the
throwaway DB's attempts or use a fresh exam.

## After the run

* Check the DB: exactly one `exam_attempts` row per student, all `Submitted`, none duplicated.
* Check API logs for `QueuePool` timeouts and Valkey errors; check `/metrics` for the failure counters.
* Record p95/p99, error rate and peak DB connections in the release notes. This script has not been run
  yet; no results exist.
