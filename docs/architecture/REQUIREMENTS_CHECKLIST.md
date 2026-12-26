# Academia — Functional & Non-Functional Requirements Checklist

> **Stack:** React + Vite + TypeScript + Tailwind CSS (Cloudflare Pages) | FastAPI + Celery (Python 3.11) | Aiven PostgreSQL (`pgvector` + `FORCE ROW LEVEL SECURITY`) | Aiven Valkey (`rediss://`) | Cloudflare R2 | Google AI Studio (`gemini-2.5-flash`)

---

## 1. Functional Requirements (FR)

### 1.1 Multi-Tenancy, Auth & RBAC
- [x] **FR-1.1:** Single board support (CBSE), Classes 10 & 12, capped at **5 schools** and **1,000 total users** (`admin_service.py`).
- [x] **FR-1.2:** 4 distinct roles (`Admin`, `HOD`, `Teacher`, `Student`) with Argon2 password hashing, JWT access tokens, `HttpOnly; SameSite=Lax` refresh cookies, and `RequireRole` route guards (`auth.py`, `App.tsx`).
- [x] **FR-1.3:** PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY`) isolating school data by `app.current_school_id` (`0001_initial_schema_and_rls.py`, `get_tenant_db`).
- [x] **FR-1.4:** Cross-school `content_grants` (read-only sharing) and `takedown_requests` governance (`admin.py`, `question_bank.py`).
- [x] **FR-1.5:** Bulk CSV user import & immutable append-only `audit_logs` with CSV export (`admin.py`, `0001_initial_schema_and_rls.py`).

### 1.2 Paper Ingestion, AI/ML & HOD Approval
- [x] **FR-2.1:** Teacher PDF paper upload to Cloudflare R2 with `python-magic` MIME check and `<= 25 MB` size limit (`storage_r2.py`, `teacher_papers.py`).
- [x] **FR-2.2:** Asynchronous Celery ingestion (`worker/tasks/ingest_paper.py`) via Aiven Valkey: PDF text + OCR fallback (`extractor.py`), question splitting with `gemini-2.5-flash` fallback (`splitter.py`), syllabus classification (`classifier.py`), and `pgvector` cosine duplicate detection (`detector.py`).
- [x] **FR-2.3:** Teacher review/correction of extracted questions and submission to HOD (`teacher_papers.py`).
- [x] **FR-2.4:** HOD approval/rejection queue and duplicate review (`Retained` / `Flagged`) (`hod.py`).
- [x] **FR-2.5:** Approved-only + active-grant Question Bank browser (`question_bank.py`), Sample Papers & Study Materials resource library (`teacher_papers.py`, `ResourceLibrarySection.tsx`), and important-question flagging/PDF export (`exports.py`).

### 1.3 Board-Pattern Exam Engine & Analytics
- [x] **FR-3.1:** Teacher exam assembly by marks/chapter weightage, publish, subjective script grading, and result finalization (`teacher_exams.py`).
- [x] **FR-3.2:** Student exam start (answer keys stripped), server-enforced Valkey timer & autosave, and idempotent submit with objective auto-scoring (`student_exams.py`, `exam_timer.py`).
- [x] **FR-3.3:** Cold-start syllabus & warm-start weak-topic recommendations (`recommender.py`, `student_analytics.py`) and HOD cohort reports (`hod_reports.py`).
- [x] **FR-3.4:** `mockData.ts` and `mockApi.ts` deleted; `LoginPage.tsx`, `CreateAccountPage.tsx`, and `Admin*` pages wired to `apiClient.ts` / live endpoints; TanStack Query + Zustand active.

---

## 2. Non-Functional Requirements (NFR)

### 2.1 Performance & Scalability
- [x] **NFR-1.1:** Route-based code splitting (`React.lazy` + `Suspense` in `App.tsx`) and non-blocking font loading (`index.html`) for fast `/login` FCP/LCP.
- [x] **NFR-1.2:** Aiven PostgreSQL free-tier connection budget respected (`pool_size=5, max_overflow=5` FastAPI + `2+2` Celery `<= 20` max connections).
- [ ] **NFR-1.3:** **100 concurrent exam submissions** verified without failure (`k6 run scripts/k6_exam_submit.js`).

### 2.2 Security & Reliability
- [x] **NFR-2.1:** `alembic upgrade head` (`0001`–`0007`) applied to Aiven PostgreSQL; 7 test accounts seeded (`1` Admin + `DPA`/`SXH` HOD/Teacher/Student).
- [x] **NFR-2.2:** Observability endpoints active: Prometheus `/metrics` and Sentry SDK hook (`main.py`).
- [ ] **NFR-2.3:** Live integration tests against Aiven PostgreSQL verifying `FORCE ROW LEVEL SECURITY` cross-school isolation and `content_grants`.

### 2.3 Quality, AI Accuracy & Deployment
- [x] **NFR-3.1:** Backend unit/API tests (`pytest backend/tests`), AI engine tests (`pytest ai_engine`), frontend `npx tsc --noEmit`, `vitest`, `npm run build`, and Playwright E2E passing (see `MASTER_BACKLOG.md` for latest verified run counts).
- [ ] **NFR-3.2:** AI pipeline benchmarked on `>= 20` labeled papers (`>= 85%` separation, `>= 80%` subject/chapter accuracy).
- [ ] **NFR-3.3:** Backend deployed to Render Free (512 MB RAM, `sentence-transformers` excluded for now); re-enable `sentence-transformers` (`all-MiniLM-L6-v2`) before hosting the dedicated AI/Celery worker on a higher-RAM server, and deploy Frontend to Cloudflare Pages.
