# Academia: Technical Audit and Project Reference

Audit date: 2026-12-27 · Branch: `development` · Scope: whole repository.
Evidence: full test suites, read-only queries on the live database, route list generated from the running application, and code inspection. `.env*` files were never opened. This document replaces nothing: `MASTER_BACKLOG.md` stays the task list and `PRODUCTION_RUNBOOK.md` stays the deployment guide.

**Status words.** *Done* = implemented and verified by a test or a live check. *Partial* = works but with a stated gap. *Open* = not done. *Unverified* = claimed elsewhere but not reproduced in this audit.

## 1. Summary

Academia is a multi-school (multi-tenant) examination and question-bank platform for CBSE/ICSE classes 10 and 12. Teachers upload papers, the system extracts and classifies questions, an HOD approves them, teachers build timed exams, students take them with integrity monitoring, and everyone gets analytics. Four roles: Admin, HOD, Teacher, Student.

| Area | Verdict |
| :-- | :-- |
| Core workflows (upload, approve, exam, grade, results) | Done and tested |
| Tenant isolation (row-level security) | Done; 3 tables and 1 policy have gaps (section 8) |
| Authentication and sessions | Done |
| AI classification | Partial: subject accuracy about 91%, chapter accuracy about 34% on public data; Gemini fallback added |
| Recommendations | Done as a rule-based ranker; not validated on real student data |
| Performance and load | Open: the load test script exists but was never run |
| Deployment | Open: images never built, no hosted environment |
| Secrets hygiene | Open: key rotation and `.env.example` review pending (section 9) |

Test evidence on 2026-12-27: backend 213 passed / 17 skipped (the skipped ones need a real PostgreSQL via `TEST_DATABASE_URL`); `ai_engine` 39 passed; frontend type check clean, 50 unit tests passed, production build clean. Live database at migration 0023 (matches code head), app role `academia_app` (no superuser, no `BYPASSRLS`).

## 2. Architecture

| Layer | Technology |
| :-- | :-- |
| Frontend | React 19, Vite, TypeScript, Tailwind; react-query with a session cache; lazy-loaded routes |
| Backend API | FastAPI, async SQLAlchemy + asyncpg, Alembic migrations (0001 to 0023) |
| Worker | Celery on Valkey (queued paper ingestion); the web upload path runs in-process |
| Database | Aiven PostgreSQL with row-level security, about 20 connection limit (pool 5 + overflow 5 in the API) |
| Cache / sessions / timers | Aiven Valkey: response cache with tag invalidation, refresh sessions, rate limits, exam timers |
| File storage | Backblaze B2 / Cloudflare R2 through an S3 client, private bucket |
| AI | Local TF-IDF + logistic regression classifier (`ai_engine/models/syllabus_lr.joblib`), Gemini for extraction, classification fallback and coaching text; syllabus JSON; duplicate detector; recommender |
| Observability | Prometheus `/metrics`, Sentry hook, `/ready` health check, structured request logs |

Code layout: `backend/app` (api/v1/endpoints, services, repositories, models, schemas, core, dependencies), `frontend/src` (pages by role, components, lib, services), `ai_engine` (classification, document_processing, duplicate_detection, recommendations, evaluation), `worker`, `scripts`, `docs`, `infrastructure`.

Request path: browser, then FastAPI (security headers, CORS, request id), then `require_roles` (role check before any cache read), then `get_tenant_db` (sets `app.current_school_id` so row-level security applies), then repository (also school-scoped), then PostgreSQL. Read endpoints go through the Valkey response cache keyed by scope (`u-<user>`, `<school>`, `admin`, `public`) and ETag revalidation. Details: `CACHING.md`.

## 3. Data model (19 tables)

| Table | Holds | Row-level security |
| :-- | :-- | :-- |
| schools | School name, code, status | Yes |
| users | Accounts, role, school, class, section, subject, password hash | Yes |
| registration_requests | Self-sign-up requests awaiting approval | No (app scoping) |
| papers | Uploaded papers/resources, status Draft/Submitted/Approved/Rejected, file key and size | Yes |
| questions | Extracted questions: stem, options, answer, marks, chapter, topic, confidence, importance, source page, variant link | Yes |
| question_versions | Edit history of a question | No (app scoping) |
| duplicate_flags | Possible duplicate pairs and their review state | Yes |
| exams | Schedule (opens_at, closes_at), duration, policy, question snapshots, per-question marks, eligibility | Yes |
| exam_attempts | A student's attempt: answers, deadline, score, per-question scores, remarks, confirmation, appeals | Yes |
| attempt_events | Integrity events (tab hidden, fullscreen exit, blur, copy, paste) | Yes |
| content_grants | Read-only sharing of a school's content with another school | Yes (write policy gap) |
| takedown_requests | Requests to remove shared content | Yes |
| audit_logs | Append-only action log | Yes |
| notifications | In-app notifications | No (app scoping) |
| school_syllabus_entries | HOD-added chapters/topics layered on the built-in syllabus | Yes |
| teacher_workspaces, workspace_members, workspace_items, workspace_comments | Shared teacher workspaces | Yes |

Migrations: 0001 schema + RLS, 0002 password hash and papers, 0003 correct option, 0004 attempt answers, 0005 exam question ids, 0006-0007 registration requests and role, 0008 paper visibility and admin approval, 0009 question versions and pending edits, 0010 notifications, 0011 exam schedule and integrity, 0012 per-question scores and remarks, 0013 attempt confirmation and appeals, 0014 duplicate review workflow, 0015 per-exam question marks, 0016 question importance, 0017 teacher workspaces, 0018 fail-closed RLS, 0019 source page and exam snapshot, 0020 question variant link, 0021 exam eligibility and late entry, 0022 school syllabus, 0023 user subject.

## 4. Workflows

### 4.1 Paper to question bank
1. **Upload** (Teacher/HOD): `POST /teacher/papers/upload` accepts PDF, PNG or JPG up to **50 MB**, checks size and file signature (magic bytes), returns a job id when `async_job=true`.
2. **Parallel work:** the file is stored in B2/R2 while questions are extracted (rules and PyMuPDF text first, per-page OCR for scans, Gemini when rules find nothing).
3. **Classify:** each question is placed into a chapter and topic by the local model; weak or missing results are checked by the keyword matcher, then by Gemini in batches of 20. Any answer is validated against the syllabus; otherwise the form values stay. Confidence below 0.6 means "needs review".
4. **Save and flag duplicates:** questions are stored as Draft; a text-similarity detector flags possible duplicates (flag only, never delete).
5. **Review:** the teacher corrects stems, options, answers, marks, chapter and difficulty, marks important questions, then **submits to HOD**.
6. **Approve:** the HOD approves or rejects; duplicates are retained or flagged. Approved questions enter the school bank. Only Draft or Rejected papers can be edited or deleted.
7. **Share:** Admin can grant read-only access to another school; takedown requests can remove shared content.

### 4.2 Exam lifecycle
1. **Build** (Teacher): choose approved questions manually or with weightage auto-assemble (per-chapter targets, shortfall report), set marks per question, open and close times, duration, section and late-entry window, and a violation policy (`warn` or `auto_submit`, limit 1 to 10). A structure panel shows the mark distribution. Publishing notifies students.
2. **Instructions page** (Student): `/student/exams/:id/instructions`, then start. Answer keys are never sent to the student.
3. **Attempt:** fullscreen is required; the server holds the timer (deadline is the smaller of start plus duration and closing time), answers autosave, and tab switches or fullscreen exits are logged and counted. Over the limit, the attempt is auto-submitted when the policy says so. Submit is idempotent; a late submit within 30 seconds uses the last autosave.
4. **Closing sweep:** a background task every 30 seconds finalises expired attempts and sends a one-time "Scripts ready" notification.
5. **Scripts locked until close:** teacher script and integrity endpoints return 409 before the closing time; grading is refused before close.
6. **Grading:** objective questions auto-scored; the teacher scores subjective ones per question with remarks; the teacher releases results and the student gets a notification and may confirm or appeal.
7. **Analytics:** student performance and recommendations; HOD cohort reports.

### 4.3 Practice and recommendations
The student bank filters by subject, chapter, topic, importance and previous-year questions; the student can practise and download a watermarked PDF (school name diagonal watermark, footer "Powered by Academia | Page N"). Recommendations rank approved questions of the student's class: focus chapters first; with history, the weakest 40% of topics get a boost; already-mastered questions go to the back; High and previous-year questions get a small boost. Each result carries a reason; Gemini may rewrite reasons as coaching text.

### 4.4 Accounts and sessions
Registration request, Admin approval, login (Argon2 hash), 10-minute access token kept in memory only, 7-day refresh cookie (HttpOnly, one cookie per browser tab so several accounts can be open), logout and refresh through Valkey sessions with a short cool-down if Valkey is down, password reset by emailed OTP with rate limits and revocation of old sessions.

## 5. API reference (103 operations)

Base path `/api/v1`. "Who" lists the roles allowed; "Any signed-in user" means any valid token; "Public" needs no token. Generated from the running application's route list on 2026-12-27.

### Admin Governance (16)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/admin/audit-logs` | Admin | List Audit Logs |
| GET | `/admin/content` | Admin | List All Content |
| PATCH | `/admin/content/{item_id}` | Admin | Update Content Status |
| GET | `/admin/grants` | Admin | List Grants |
| POST | `/admin/grants` | Admin | Create Grant |
| DELETE | `/admin/grants/{grant_id}` | Admin | Revoke Grant |
| GET | `/admin/schools` | Admin | List Schools |
| POST | `/admin/schools` | Admin | Create School |
| PATCH | `/admin/schools/{school_id}` | Admin | Update School |
| GET | `/admin/takedowns` | Admin | List Takedowns |
| POST | `/admin/takedowns/{takedown_id}/resolve` | Admin | Resolve Takedown |
| GET | `/admin/telemetry` | Admin | Get Telemetry |
| GET | `/admin/users` | Admin | List Users |
| POST | `/admin/users` | Admin | Create User |
| POST | `/admin/users/bulk-import` | Admin | Bulk Import Users |
| PATCH | `/admin/users/{user_id}` | Admin | Update User |

### Approved Question Bank (4)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/question-bank` | Any signed-in user | Browse Approved Bank |
| GET | `/question-bank/resources` | Admin, HOD, Student, Teacher | List Approved Resources |
| PATCH | `/question-bank/{question_id}/importance` | HOD, Teacher | Set Question Importance |
| POST | `/question-bank/{question_id}/takedown-request` | Admin, HOD, Teacher | Request Takedown |

### Authentication (5)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| POST | `/auth/forgot-password` | Public | Forgot Password |
| POST | `/auth/login` | Public | Login |
| POST | `/auth/logout` | Public | Logout |
| POST | `/auth/refresh` | Public | Refresh |
| POST | `/auth/reset-password` | Public | Reset Password |

### HOD Approval (9)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/hod/duplicates` | HOD | List Duplicates |
| POST | `/hod/duplicates/{flag_id}/resolve` | HOD | Resolve Duplicate |
| POST | `/hod/papers/{paper_id}/accept-unique` | HOD | Accept Unique Paper Questions |
| POST | `/hod/papers/{paper_id}/approve` | HOD | Approve Paper |
| POST | `/hod/papers/{paper_id}/reject` | HOD | Reject Paper |
| GET | `/hod/question-edits` | HOD | List Pending Question Edits |
| POST | `/hod/questions/{question_id}/approve-edit` | HOD | Approve Question Edit |
| POST | `/hod/questions/{question_id}/reject-edit` | HOD | Reject Question Edit |
| GET | `/hod/submissions` | HOD | List Submissions |

### HOD Reports (1)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/hod/reports` | HOD | Get Academic Reports |

### HOD Syllabus (3)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/hod/syllabus` | HOD, Admin | List Hod Syllabus |
| POST | `/hod/syllabus` | HOD, Admin | Upsert Hod Syllabus Entry |
| DELETE | `/hod/syllabus/{entry_id}` | HOD, Admin | Delete Hod Syllabus Entry |

### Health (4)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/` | Public | Root |
| GET | `/ping` | Public | Ping |
| GET | `/health` | Public | Health Check |
| GET | `/ready` | Public | Readiness Check |

### Notifications (3)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/notifications` | Any signed-in user | List Notifications |
| POST | `/notifications/read-all` | Any signed-in user | Mark All Notifications Read |
| PATCH | `/notifications/{notification_id}/read` | Any signed-in user | Mark Notification Read |

### PDF Export (3)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/question-bank/export.pdf` | Any signed-in user | Export Question Bank Pdf |
| GET | `/question-bank/resources/{paper_id}/file.pdf` | Any signed-in user | Download Resource Pdf |
| GET | `/teacher/papers/{paper_id}/preview.pdf` | HOD, Teacher | Preview Paper Pdf |

### Registration (7)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/admin/registration-requests` | Admin | List Registration Requests |
| PATCH | `/admin/registration-requests/{request_id}` | Admin | Update Registration Request |
| POST | `/admin/registration-requests/{request_id}/decision` | Admin | Decide Registration Request |
| GET | `/auth/registration-options` | Public | Get Registration Options |
| POST | `/auth/request-account` | Public | Request Account |
| POST | `/auth/send-otp` | Public | Send Otp |
| POST | `/auth/verify-otp` | Public | Verify Otp |

### Student Analytics & Recommendations (3)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/student/performance` | Student | Get Student Performance |
| POST | `/student/practice/check` | Student | Check Practice Mcq |
| GET | `/student/recommendations` | Student | Get Ai Recommendations |

### Student Examinations (9)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/student/exams` | Student | List Assigned Exams |
| PUT | `/student/exams/{exam_id}/autosave` | Student | Autosave Exam |
| POST | `/student/exams/{exam_id}/events` | Student | Report Attempt Events |
| POST | `/student/exams/{exam_id}/start` | Student | Start Exam |
| POST | `/student/exams/{exam_id}/submit` | Student | Submit Exam |
| GET | `/student/results` | Student | List Student Results |
| POST | `/student/results/{attempt_id}/appeal` | Student | Appeal Student Result |
| POST | `/student/results/{attempt_id}/confirm` | Student | Confirm Student Result |
| GET | `/student/results/{attempt_id}/review` | Student | Review Attempt |

### Syllabus (1)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/syllabus` | HOD, Admin | Get Syllabus |

### Sync (1)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/sync` | Any signed-in user | Sync Versions |

### Teacher Examinations (11)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/teacher/exams` | HOD, Teacher | List School Exams |
| POST | `/teacher/exams` | HOD, Teacher | Create Or Publish Exam |
| POST | `/teacher/exams/auto-assemble` | HOD, Teacher | Auto Assemble Exam |
| GET | `/teacher/exams/used-questions` | HOD, Teacher | List Used Questions |
| DELETE | `/teacher/exams/{exam_id}` | HOD, Teacher | Delete Exam |
| GET | `/teacher/exams/{exam_id}/integrity` | HOD, Teacher | List Exam Integrity |
| GET | `/teacher/exams/{exam_id}/roster` | HOD, Teacher | List Live Roster |
| POST | `/teacher/exams/{exam_id}/roster/{attempt_id}/extend` | HOD, Teacher | Extend Student Time |
| GET | `/teacher/exams/{exam_id}/scripts` | HOD, Teacher | List Exam Scripts |
| GET | `/teacher/exams/{exam_id}/scripts/{attempt_id}` | HOD, Teacher | Get Exam Script Detail |
| PATCH | `/teacher/exams/{exam_id}/scripts/{attempt_id}/grade` | HOD, Teacher | Grade Subjective Script |

### Teacher Papers (13)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| POST | `/teacher/duplicates/{flag_id}/respond` | HOD, Teacher | Respond To Duplicate Check |
| GET | `/teacher/papers` | HOD, Teacher | List My Papers |
| POST | `/teacher/papers/upload` | HOD, Teacher | Upload Paper |
| GET | `/teacher/papers/upload-jobs/{job_id}` | HOD, Teacher | Get Upload Job Status |
| DELETE | `/teacher/papers/{paper_id}` | HOD, Teacher | Delete Draft Paper |
| PATCH | `/teacher/papers/{paper_id}` | HOD, Teacher | Rename Paper |
| GET | `/teacher/papers/{paper_id}/duplicate-checks` | HOD, Teacher | List Teacher Duplicate Checks |
| GET | `/teacher/papers/{paper_id}/questions` | HOD, Teacher | Get Paper Questions |
| POST | `/teacher/papers/{paper_id}/questions` | HOD, Teacher | Add Missing Question |
| POST | `/teacher/papers/{paper_id}/submit` | HOD, Teacher | Submit Paper To Hod |
| DELETE | `/teacher/questions/{question_id}` | HOD, Teacher | Remove Extracted Question |
| PATCH | `/teacher/questions/{question_id}` | HOD, Teacher | Update Extracted Question |
| GET | `/teacher/questions/{question_id}/versions` | HOD, Teacher | List Question Versions |

### Teacher Workspaces (10)

| Method | Path | Who | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/teacher/workspaces` | Teacher, HOD | List Workspaces |
| POST | `/teacher/workspaces` | Teacher, HOD | Create Workspace |
| DELETE | `/teacher/workspaces/{workspace_id}` | Teacher, HOD | Delete Workspace |
| GET | `/teacher/workspaces/{workspace_id}` | Teacher, HOD | Get Workspace |
| POST | `/teacher/workspaces/{workspace_id}/comments` | Teacher, HOD | Add Workspace Comment |
| POST | `/teacher/workspaces/{workspace_id}/items` | Teacher, HOD | Add Workspace Item |
| DELETE | `/teacher/workspaces/{workspace_id}/items/{item_id}` | Teacher, HOD | Delete Workspace Item |
| PATCH | `/teacher/workspaces/{workspace_id}/items/{item_id}` | Teacher, HOD | Update Workspace Item |
| POST | `/teacher/workspaces/{workspace_id}/join` | Teacher, HOD | Join Workspace |
| PATCH | `/teacher/workspaces/{workspace_id}/status` | Teacher, HOD | Update Workspace Status |
Operational endpoints outside `/api/v1`: `/health`, `/ready` (database and Valkey check), `/metrics` (Prometheus), `/`.

## 6. Frontend routes

| Role | Routes |
| :-- | :-- |
| Public | `/login`, `/register`, `/forgot-password`, `/reset-password` |
| Admin | `/admin`, `/admin/schools`, `/admin/users`, `/admin/content`, `/admin/monitoring` |
| HOD | `/hod`, `/hod/submissions`, `/hod/papers/:id/review`, `/hod/duplicates`, `/hod/reports`, `/hod/syllabus` |
| Teacher | `/teacher`, `/teacher/upload`, `/teacher/papers/:id/extract`, `/teacher/bank`, `/teacher/exams/new`, `/teacher/workspace`, `/teacher/workspace/:id`, `/teacher/evaluate`, `/teacher/exams/:id/evaluate[/:attemptId]` |
| Student | `/student`, `/student/exams`, `/student/exams/:id/instructions`, `/student/exams/:id/live`, `/student/results`, `/student/bank`, `/student/performance` |

## 7. Functional requirements

| ID | Requirement | Status | Evidence / gap |
| :-- | :-- | :-- | :-- |
| FR-1.1 | CBSE/ICSE, classes 10 and 12, capped at 5 schools and 1,000 users | Done | Admin service limits; class values restricted to 10 and 12 |
| FR-1.2 | Four roles, Argon2, JWT access token, HttpOnly refresh cookie, route guards | Done | Auth tests, per-tab session tests |
| FR-1.3 | Row-level security per school | Done | 15 tables with fail-closed policies on the live database; 3 tables without (section 8) |
| FR-1.4 | Cross-school grants and takedowns | Done | Admin endpoints and tests |
| FR-1.5 | Bulk user import (validated before insert) and append-only audit log with CSV export | Done | Admin tests |
| FR-2.1 | Teacher upload with signature and size checks | Done | Limit now 50 MB (the original spec said 25 MB; documents not yet updated) |
| FR-2.2 | Extraction, OCR, classification, duplicate detection | Partial | Works; chapter accuracy low (about 34% on public data); Gemini fallback added; vector (pgvector) similarity replaced by a hash-embedding and text detector, real semantic embeddings open (AI-3) |
| FR-2.3 | Teacher review, correction, submit to HOD | Done | Includes importance flag, version history |
| FR-2.4 | HOD approve/reject and duplicate review | Done | Duplicates are flagged, never auto-deleted |
| FR-2.5 | Approved-only bank, resources, important questions, PDF export | Done | Topic filter, watermark and footer implemented |
| FR-3.1 | Exam assembly by weightage, publish, grading, release | Done | Auto-balance reports shortfalls |
| FR-3.2 | Timed exam with server timer, autosave, idempotent submit, auto-scoring | Done | Tests for deadline, late submit, idempotency |
| FR-3.3 | Recommendations (cold and warm start) and HOD cohort reports | Partial | Rule-based; only synthetic evaluation (F-9 real data open) |
| FR-3.4 | Live frontend, no mock data | Done | Mock files removed |
| FR-4.1 | Exam schedule with open and close times | Done | Migration 0011 |
| FR-4.2 | Fullscreen and tab-switch monitoring with policy | Done | Needs a live browser rehearsal |
| FR-4.3 | Scripts available to teacher only after close | Done | 409 before close; sweeper notification |
| FR-4.4 | Exam instructions page before start | Done | Route present |
| FR-4.5 | Important questions with priority | Done | Migration 0016; filters and badges |
| FR-4.6 | School-wise syllabus and HOD custom entries | Done | Migrations 0022 and 0023; custom list starts empty by design |
| FR-4.7 | Teacher shared workspaces with comments | Done | Migration 0017, 10 endpoints |
| FR-4.8 | Notifications (in-app) | Done | Events: exam published, scripts ready, grade released, takedown decision, new registration |
| FR-4.9 | Email notifications | Open | SMTP code exists; no provider configured (F-7) |
| FR-4.10 | Adaptive practice, blueprint generator, exam invite links | Open | EX-4, EX-5 |
| FR-4.11 | AI grading of written answers | Open | AI-5 |

## 8. Non-functional requirements

### 8.1 Security

| Item | Status | Notes |
| :-- | :-- | :-- |
| Tenant isolation | Done / Partial | App runs as `academia_app`; 15 tables fail closed. Gaps: `notifications`, `question_versions`, `registration_requests` have no RLS; the `content_grants` write policy still allows writes when no school is bound |
| Authentication | Done | Argon2; 10-minute in-memory access token; 7-day per-tab refresh cookie; reset OTP rate-limited; sessions revoked on password reset |
| Authorization | Done | `require_roles` runs before cache reads; repository-level school scoping |
| Upload safety | Done | Size cap, magic-byte check, private bucket, storage failures return 503 without leaking details |
| Security headers | Done | nosniff, frame deny, referrer policy, permissions policy, HSTS in production, CSP |
| Startup safety | Done | Production boot is refused on unsafe config (localhost CORS, missing frontend URL) |
| Secrets | Open | Sentry key and demo passwords to rotate (P0-5); `.env.example` flagged by a secret scan and not reviewed; demo password literal in `frontend/tests/navigation-cache.spec.ts` |
| Valkey timeouts | Accepted | Guardrail says 0.25 s; actual connect 3.0 s and read 2.5 s, kept with the owner's approval (2026-12-26) |

### 8.2 Performance and scalability

| Item | Status | Notes |
| :-- | :-- | :-- |
| Code splitting and cache layers | Done | Seven cache layers documented in `CACHING.md` |
| Connection budget | Done | API pool 5+5, worker 2+2, within the 20-connection limit |
| Upload speed | Done | Shared storage client, parallel store and extract, early client-side size check, 120 s read timeout |
| 100 concurrent submissions | Open | `scripts/k6_exam_submit.js` written, never run |
| Memory per upload | Note | The whole file is held in memory; 50 MB times many concurrent uploads adds up |

### 8.3 Reliability and operations

| Item | Status | Notes |
| :-- | :-- | :-- |
| Health and readiness | Done | `/ready` checks database and Valkey |
| Degraded modes | Done | Valkey down: login uses a cool-down and the app keeps working; storage failure: 503; Gemini failure: rule-based extraction and local classifier still work; second Gemini key supported (`GEMINI_API_KEY_FALLBACK`) |
| Metrics and alerts | Partial | Metrics defined; alert thresholds are suggestions only |
| Background sweeper | Done | 30-second cycle; live behaviour not yet observed in a long run (EX-3) |
| Containers | Open | Dockerfiles, compose and `.dockerignore` written; images never built |
| Backups and runbook | Done | `PRODUCTION_RUNBOOK.md` covers setup order, migrations, rotation, incidents |

### 8.4 Quality and AI accuracy

| Item | Status | Notes |
| :-- | :-- | :-- |
| Automated tests | Done | See section 1 |
| Real-database tests | Unverified | 17 PostgreSQL-backed tests skip without `TEST_DATABASE_URL`; the backlog reports them passing earlier, but Docker was off in this audit |
| Classifier accuracy | Open | Saved report: 91.26% subject, 33.54% chapter, 0.00% high-confidence coverage (public NCERT data). The backlog's 92.14 / 80.39 / 89.52% figures are not reproduced anywhere |
| Duplicate detector | Unverified | Benchmark F1 about 99% used 800 script-generated pairs; threshold lowered 0.85 to 0.65 on that basis; recheck on real labelled pairs |
| Evaluation on at least 20 labelled real papers | Open | P2-1 |
| Browser UX audit | Partial | Role audits were done earlier; exam-taking and fullscreen flows need a hand rehearsal |

### 8.5 Deployment

Open. Target is Cloudflare Pages for the frontend and a container host for the API and worker. `frontend/public/_headers` still contains the `YOUR-API-HOST` placeholder (P0-9), and a verified email sending domain is needed (P0-10).

## 9. Findings and risks (ranked)

1. **Secrets (high):** rotate the Sentry key and demo passwords; review `.env.example` (a secret scan flags it); remove the demo password literal from the tracked Playwright test.
2. **RLS gaps (medium):** add row-level security to `notifications`, `question_versions`, `registration_requests`; close the `content_grants` fail-open write policy.
3. **AI claims (medium):** do not quote chapter accuracy above the measured 34% until it is reproduced on real papers; treat the duplicate threshold as provisional.
4. **Untracked bulk files (medium):** `experiments/` (249 MB with a 256 MB model) and an empty `academia_pre_rls.dump` are not git-ignored. Ignore or delete before committing.
5. **Tunnel script (medium):** `start_travel_tunnel.ps1` (uncommitted) sets 6-hour tokens and exposes a backend wired to the shared database. Demo use only.
6. **Shared development database (medium):** the demo and tests run against one remote database with a small connection limit; migrations and seeds on it need the owner's approval.
7. **Extraction quality (low):** some options lose fraction symbols and operators (for example `4/13` read as "4 13"); answers are usually absent from papers, so teachers must pick them.
8. **Documentation drift (low):** older docs still say 25 MB upload and list stale statuses; this file and `MASTER_BACKLOG.md` are current.

## 10. Remaining work

Owner actions: P0-5 rotate keys and passwords; P0-9 real API host in `_headers`; P0-10 verified email domain; P0-11 secret-scanner allowlist; second Gemini key; deployment (E-7).
Engineering: run the k6 load test (P2-4); label at least 20 real papers and re-measure classifier and duplicates (P2-1, P2-6); real semantic embeddings (AI-3); school-syllabus review (AI-1); adaptive practice and blueprint (EX-4); invite links (EX-5); AI grading (AI-5); email provider (F-7); real attempt data for the recommender (F-9); live observation of the sweeper (EX-3); RLS gaps; fraction extraction fix.

## 11. How to run

See `DEMO_GUIDE.md` for the demo and `PRODUCTION_RUNBOOK.md` for production. Quick local start: `scripts/start_demo.ps1 -Reset` (migrates, reseeds the DPA demo school, starts the API on :8000), then `npm run dev` in `frontend/`. A bare `uvicorn` refuses to start while `.env` says production.
