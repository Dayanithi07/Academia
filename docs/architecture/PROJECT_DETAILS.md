# Academia — Multi-School Board Examination & Intelligent Question Bank Platform

> **Problem Statement 01 / Education**  
> **Project Name:** Academia  
> **Scope:** 1 Board · Classes 10 & 12 · Up to 5 Schools · Up to 1,000 Students · 100 Concurrent Exam Takers

---

## 1. Executive Summary & Problem Statement

Schools lack a secure, shared repository for teacher-contributed examination papers and a consistent way for students to practice board-pattern questions and identify learning gaps.

**Academia** solves this by providing:
1. A **multi-tenant, school-isolated platform** (up to 5 schools, 1,000 students, 100 concurrent exam takers) with role-based dashboards for **Administrators, HODs, Teachers, and Students**.
2. An **AI-powered document ingestion pipeline** that extracts questions from digital PDFs and scanned/image-based papers, classifies them against the board syllabus (board, class, subject, chapter, topic, marks, difficulty), and detects semantic duplicates without auto-deleting them.
3. A **governed HOD approval workflow** (`Draft → Submitted → Approved / Rejected`) ensuring only vetted questions enter the approved bank.
4. A **board-pattern examination engine** with marks/chapter weightage assembly, server-side deadlines, autosave, mark-for-review, automatic submission, objective answer-key scoring, and manual subjective marking.
5. An **explainable AI practice recommendation engine** that serves syllabus-based practice at cold start and weak-topic practice thereafter.

---

## 2. System Architecture & Tech Stack

### 2.1 Architecture Overview (4-Layer Cloud & Containerized Design)

1. **Frontend Layer (Hosted on Vercel)**
   - **Framework:** React + Vite + TypeScript (reusable components across 4 role dashboards, type safety).
   - **Styling:** Tailwind CSS (consistent design system without per-component color configs).
   - **Server State:** TanStack Query (React Query) for caching, polling, and syncing FastAPI data.
   - **Client State:** Zustand for UI state, exam timer state, and local navigation/filter state.

2. **Backend Layer (Docker Hosting)**
   - **Reverse Proxy & Security Shield:** Nginx (HTTPS termination, reverse proxy, rate limiting, DDoS/bot protection, hides backend IP). Managed cloud deployments also use Cloudflare in front.
   - **API Framework:** FastAPI (Python, async I/O, REST APIs, automatic OpenAPI docs, Pydantic v2 request/response validation).
   - **Authentication & Authorization:**
     - **JWT:** Short-lived Access Tokens (5–10 minutes) + Refresh Tokens validated by backend.
     - **Password Hashing:** Argon2.
     - **RBAC:** Role-Based Access Control (`admin`, `hod`, `teacher`, `student`).
   - **Business Logic Modules:** Schools, Users, Papers, Questions, Exams, Attempts, Evaluation, Results, Recommendations, Audit Logs.

3. **Background & AI Processing Layer (Docker)**
   - **Task Queue:** Celery + Celery Workers.
   - **Document Extraction:** PyMuPDF (digital PDFs) + Tesseract / PaddleOCR (scanned PDFs & images).
   - **Question Separation:** Regex for structured patterns + Gemini API fallback for complex/unstructured layouts.
   - **Classification & Embeddings:**
     - **Sentence Transformers:** Generates dense vector embeddings for semantic similarity & duplicate detection.
     - **Logistic Regression:** Supervised classification for subject, chapter, topic, and difficulty using labeled training examples.
   - **Recommendation Engine:** Cold-start syllabus recommender + attempt-level weak-topic ranker with human-readable explanations.

4. **Data Layer (Managed Services)**
   - **Primary Database:** Supabase PostgreSQL with:
     - **SQLAlchemy** (ORM) + **Alembic** (version-controlled migrations across local, test, staging, production).
     - **pgvector** extension for storing and querying question embeddings.
     - **PostgreSQL Row-Level Security (RLS)** for strict school-level data isolation.
     - **Indexing & Connection Pooling** to handle 100 concurrent exam takers without connection exhaustion.
   - **Private File Storage:** Cloudflare R2 (original exam PDFs, scanned papers, images, study materials, processed documents).
   - **Cache & Session/Timer Store:** Upstash Redis (exam state, rate-limit counters, hot question cache).
   - **Message Broker:** CloudAMQP RabbitMQ (durable task queue for uploads and AI processing even if user closes session).

5. **Monitoring, CI/CD & Testing**
   - **Metrics:** Prometheus (API duration, CPU/memory, active requests, worker time, failed jobs) + Grafana (dashboards & alerts).
   - **Error Tracking:** Sentry (FastAPI exceptions, failed API responses, React crashes).
   - **CI/CD:** GitHub Actions (install dependencies → run Pytest → lint/typecheck → build Docker image → deploy).
   - **Testing:** `pytest` / `unittest` (unit & integration), `Locust` (Python realistic user workflows for 100 concurrent students), `k6` (JS CI/CD load & simultaneous submission testing).

### 2.2 UI/UX Design System — "Nordic Fjord & Slate"

All frontend dashboards, modals, and student examination interfaces follow the **Nordic Fjord & Slate** palette (supporting both Light and Dark modes via Tailwind CSS tokens), avoiding heavy drop shadows in favor of crisp `1px` borders:

| Token Role | Light Mode | Dark Mode | Placement Rules |
| :--- | :--- | :--- | :--- |
| **Canvas (Page Background)** | `#F4F4F1` (Raw Plaster) | `#141516` (Matte Obsidian) | Main page background |
| **Surface (Cards / Inputs)** | `#E8E8E3` (Pebble) | `#1F2123` (Graphite) | Cards, sidebar, modals, search & input backgrounds |
| **Hover Surface** | `#DFDFD9` (Warm Stone) | `#292C2F` (Slate Hover) | Hover states for cards, table rows, secondary buttons |
| **Borders & Dividers** | `#D6D6CE` (Subtle Limestone) | `#2E3135` (Dark Iron) | `1px` borders and dividers between cards and rows |
| **Primary Ink & CTA** | `#1E2022` (Carbon Ink) | `#F4F4F1` (Chalk White) | Primary headings, main text, primary CTA buttons (Dark Mode CTA uses `#141516` text), active sidebar items |
| **Secondary Ink** | `#5C6166` (Weathered Slate) | `#9BA1A6` (Mist Gray) | Subtitles, labels, timestamps, inactive icons |
| **Brand Accent** | `#3B627E` (Muted Slate Blue) | `#6899BD` (Soft Glacier) | Progress rings, active chart bars, checked checkboxes, focus rings, streak badges (`12%` opacity tint in Light / `15%` in Dark) |
| **Success** | `#3D6B58` | `#6CA38B` | Approved badges, autosave synced, passing/high mastery alerts |
| **Warning** | `#B57B38` | `#DDA35D` | Submitted/pending review, duplicate flags, mark-for-review tags |
| **Error** | `#B84A4A` | `#D97373` | Rejected papers, takedowns, validation errors, weak-topic alerts |

---

## 3. Functional Requirements (FR-01 to FR-09)

### FR-01: User and School Management
- Register and manage up to 5 schools; configure board and classes (10 & 12).
- Register users under their respective schools with 4 roles: **Administrator, Teacher, HOD, Student**.
- Role-specific dashboards; secure login/logout with Argon2 password hashing and JWT (5–10 min access + refresh).
- Manage user profiles and account status (active/suspended).
- Enforce school-scoped data isolation; allow **explicit content grants** as the only cross-school sharing exception.

### FR-02: Question Bank and Resource Management
- Teachers upload examination papers and study resources (digital PDFs, scanned PDFs, images).
- Organize by **Board, Class (10/12), Subject, Chapter, Topic**.
- Validate file signatures (magic bytes) and file sizes before storage in Cloudflare R2.
- Record uploader info and upload timestamps.
- Browse approved questions, previous-year papers, and important questions with subject/chapter/topic filters.
- Teacher correction screen for extracted questions and duplicate-review screen.
- Support content takedown and maintain full approval status & history.

### FR-03: HOD Approval Workflow
- Workflow states: `Draft → Submitted → Approved / Rejected`.
- Teachers submit uploaded/corrected papers for approval.
- HODs review extracted questions, approve or reject with feedback, and record decision metadata.
- Only `Approved` content enters the approved question bank.
- Rejected papers can be corrected by teachers and resubmitted.

### FR-04: Examination Management
- Teachers create examinations with board-pattern paper assembly (marks-based selection, chapter-wise weightage, duration, deadlines, instructions).
- Students start assigned exams, view questions with navigation palette, and mark questions for review.
- **Autosave** answers continuously; enforce **server-side deadlines**; **auto-submit** on expiry.
- Support submission retries/recovery and prevent duplicate submissions.
- Maintain complete examination attempt history.

### FR-05: Evaluation and Results
- Auto-evaluate objective questions using answer keys.
- Manual evaluation interface for subjective answers.
- Calculate total marks, generate student results, and preserve attempt history.
- Display **topic-level, chapter-level, and subject-level** performance reports for students, teachers, and HODs.

### FR-06: AI-Based Document Processing
- Extract text from digital PDFs (PyMuPDF) and OCR scanned PDFs/images (Tesseract/PaddleOCR).
- Separate individual questions using Regex + Gemini LLM fallback.
- Output structured records: `question_text`, `question_number`, `marks`, `source_reference`, and `confidence_score`.
- Support teacher correction of extraction errors.

### FR-07: AI-Based Question Classification & Duplicate Detection
- Classify board, subject, chapter, topic, marks, and difficulty against syllabus with confidence scores.
- Allow human correction of classifications.
- Detect semantically similar / reworded questions using Sentence Transformers + `pgvector`.
- **Flag duplicates for human review — NEVER auto-delete.**

### FR-08: Intelligent Practice Recommendations
- **Cold Start:** Recommend syllabus-based practice questions for new students.
- **Warm Start:** Analyze attempt-level performance, identify weak topics, and rank eligible questions from the approved bank.
- Provide clear **explanations/reasons** for why each question/topic was recommended.

### FR-09: Reports and Administration
- School-level dashboards, student performance reports, subject/chapter summaries, and attempt history.
- Admin management of schools, users, content takedowns, cross-school grants, and **audit logs** for sensitive actions.

---

## 4. Non-Functional Requirements (NFR-01 to NFR-11)

- **NFR-01 Performance:** 100 concurrent exam takers; fast question loading; responsive autosave; async paper processing; DB indexing & connection pooling.
- **NFR-02 Scalability:** Up to 5 schools, 1,000 students; horizontally scalable API & Celery workers; Redis caching.
- **NFR-03 Security:** Argon2, JWT, RBAC, PostgreSQL RLS, explicit cross-school grants only, file signature validation, HTTPS, rate limiting, secret management, audit logs, immutable submitted exam records.
- **NFR-04 Reliability:** No lost answers on network blips; autosave & recovery; server-side auto-submit; idempotent submission; Celery job retries; atomic DB transactions.
- **NFR-05 Availability:** Graceful degradation and service health monitoring during scheduled exams.
- **NFR-06 Data Integrity:** Strict FK relationships; preserve approved paper snapshots used in exams; sync between Celery jobs and DB.
- **NFR-07 Usability:** Role-specific dashboards; simple exam navigation; clear timer; responsive UI; straightforward correction/approval flows.
- **NFR-08 Maintainability:** Modular backend, separated frontend, reusable React components, Alembic migrations, automated tests, OpenAPI docs.
- **NFR-09 Compatibility:** Modern browsers, desktop/mobile responsive, PDF & common image formats, Dockerized services.
- **NFR-10 Observability:** Prometheus + Grafana metrics, Sentry error tracking, security/audit event logging.
- **NFR-11 AI/ML Quality:**
  - Label ≥ 20 papers for evaluation.
  - **≥ 85%** question separation accuracy.
  - **≥ 80%** subject and chapter classification accuracy.
  - Report duplicate detection **precision & recall**.
  - Confidence scores + human-in-the-loop corrections + explainable recommendations.

---

## 5. Integration Contracts

1. **Document Ingestion Contract:**
   - **Input:** Upload Job (`file_url` in R2, `school_id`, `uploader_id`, `board`, `class_level`, `subject_hint`).
   - **Output:** Structured Questions (`question_number`, `question_text`, `marks`, `source_reference`, `extraction_confidence`, `classification` [board, subject, chapter, topic, difficulty, confidence], `duplicate_candidate_ids[]`).
2. **Recommendation Contract:**
   - **Input:** `student_id`, `approved_bank_filter` (board, class, subject), `attempt_item_scores[]`.
   - **Output:** Ranked `question_ids[]` with `reason` strings (e.g., *"Weak accuracy (42%) in Quadratic Equations — high board weightage"*).

---

## 6. Complete Pages, User Flows & Button Specifications

### 6.1 Public / Authentication Pages
1. **Login Page (`/login`)**
   - **Functionality:** Email/username + password authentication, Argon2 verification, JWT issuance, error display on invalid credentials, redirect to role dashboard.
   - **Buttons & Controls:**
     - `Email` & `Password` inputs (with show/hide toggle)
     - **`Login`** button
     - `Forgot Password` link (if enabled)

---

### 6.2 Administrator Pages (Matches Admin Flowchart)
1. **Admin Dashboard (`/admin`)**
   - **Functionality:** Overview cards (Total Schools [max 5], Total Users [max 1,000], Active Exams, Pending Takedowns, System Health).
   - **Buttons:** **`Manage Schools`**, **`Manage Users`**, **`Content & Grants`**, **`Platform Monitoring`**, **`Logout`**.
2. **School Management (`/admin/schools`)**
   - **Functionality:** Register up to 5 schools, configure Board & Classes (10, 12), activate/deactivate schools.
   - **Buttons:** **`+ Register School`**, **`Configure Board & Classes`**, **`Save School`**, **`Edit`**, **`Deactivate / Activate`**, **`Return to Dashboard`**.
3. **User Management (`/admin/users`)**
   - **Functionality:** Create/register users, assign School, assign Role (`Admin`, `HOD`, `Teacher`, `Student`), manage account status.
   - **Buttons:** **`+ Create User`**, **`Bulk Import CSV`**, **`Assign School`**, **`Assign Role`**, **`Toggle Active/Suspend`**, **`Save User`**, **`Return to Dashboard`**.
4. **Content Management & Cross-School Grants (`/admin/content`)**
   - **Functionality:** Review content status across schools, handle takedown requests, manage explicit cross-school content grants.
   - **Buttons:** **`Review Takedown Requests`**, **`Approve Takedown`**, **`Dismiss Takedown`**, **`+ Grant Cross-School Access`**, **`Revoke Grant`**, **`Return to Dashboard`**.
5. **Platform Monitoring & Audit Logs (`/admin/monitoring`)**
   - **Functionality:** View usage & activity metrics, filter/inspect immutable audit logs.
   - **Buttons:** **`Filter Logs`** (by date, school, actor, action), **`Export Audit CSV`**, **`Open Grafana/Sentry`** (external admin link), **`Return to Dashboard`**.

---

### 6.3 HOD Pages (Matches HOD Flowchart)
1. **HOD Dashboard (`/hod`)**
   - **Functionality:** Pending paper count, flagged duplicate count, school subject/chapter performance summary.
   - **Buttons:** **`Pending Paper Submissions`**, **`Duplicate Review`**, **`Academic Reports`**, **`Logout`**.
2. **Pending Paper Submissions (`/hod/submissions`)**
   - **Functionality:** List of teacher-submitted papers (`Submitted` status).
   - **Buttons:** **`Open Submitted Paper`**, **`Filter by Subject/Teacher`**, **`Return to Dashboard`**.
3. **Paper Review & Approval Screen (`/hod/submissions/:paperId`)**
   - **Functionality:** Inspect extracted questions, marks, syllabus classification, confidence scores, and source PDF side-by-side.
   - **Buttons:** **`Approve Paper`** (publishes to Approved Question Bank), **`Reject with Feedback`** (opens feedback modal → returns to Teacher for correction), **`Flag Question`**, **`Return to Dashboard`**.
4. **Duplicate Review Screen (`/hod/duplicates`)**
   - **Functionality:** Side-by-side comparison of semantically similar/reworded questions detected by `pgvector` + Sentence Transformers.
   - **Buttons:** **`Inspect Similar Questions`**, **`Flag for Resolution`** (marks duplicate without deleting), **`Retain Both Questions`** (marks as distinct), **`Return to Dashboard`**.
5. **Academic Reports (`/hod/reports`)**
   - **Functionality:** View subject performance, chapter & topic learning gaps across the school.
   - **Buttons:** **`Filter by Class/Subject`**, **`Export Report PDF/CSV`**, **`Return to Dashboard`**.

---

### 6.4 Teacher Pages
1. **Teacher Dashboard (`/teacher`)**
   - **Functionality:** Upload status tracker, rejected papers needing correction, created exams, pending subjective evaluations.
   - **Buttons:** **`Upload Paper / Resource`**, **`My Submissions`**, **`Browse Question Bank`**, **`Create Examination`**, **`Evaluate Submissions`**, **`Logout`**.
2. **Upload Paper & Resource (`/teacher/upload`)**
   - **Functionality:** Drag-and-drop PDF/image upload, file signature/size validation, metadata tagging (Board, Class 10/12, Subject, Chapter, Topic, Previous Year / Important flag). Triggers Celery AI pipeline.
   - **Buttons:** **`Select File`**, **`Upload & Process`**, **`Cancel`**, **`Return to Dashboard`**.
3. **Question Extraction & Correction Screen (`/teacher/papers/:paperId/review`)**
   - **Functionality:** View AI-extracted questions, confidence scores, and classifications; edit text, number, marks, chapter/topic, or difficulty.
   - **Buttons:** **`Edit Question`**, **`Save Correction`**, **`Add Missing Question`**, **`Submit to HOD`** (changes `Draft` → `Submitted`), **`Resubmit Paper`** (after rejection), **`Return to Dashboard`**.
4. **Approved Question Bank Browser (`/teacher/bank`)**
   - **Functionality:** Browse approved questions, previous-year papers, and important questions with filters.
   - **Buttons:** **`Filter`** (Board, Class, Subject, Chapter, Topic, Difficulty, PYQ), **`View Source`**, **`Report / Request Takedown`**, **`Return to Dashboard`**.
5. **Examination Builder (`/teacher/exams/new`)**
   - **Functionality:** Board-pattern paper assembly with total marks, chapter-wise weightage, duration, deadline, instructions, and assigned students/classes.
   - **Buttons:** **`Auto-Assemble by Weightage`**, **`Add/Remove Question`**, **`Preview Paper`**, **`Publish Examination`**, **`Save Draft`**, **`Return to Dashboard`**.
6. **Subjective Evaluation Screen (`/teacher/exams/:examId/evaluate`)**
   - **Functionality:** View student subjective answers alongside model answer/rubric and assign marks.
   - **Buttons:** **`Save Marks`**, **`Next Student`**, **`Finalize & Publish Results`**, **`Return to Dashboard`**.

---

### 6.5 Student Pages (Matches Student Flowchart)
1. **Student Dashboard (`/student`)**
   - **Functionality:** Assigned examinations, AI practice recommendations, recent results, and weak-topic alerts.
   - **Buttons:** **`Assigned Examinations`**, **`Browse Question Bank`**, **`Performance Dashboard`**, **`Start Recommended Practice`**, **`Logout`**.
2. **Assigned Examinations (`/student/exams`)**
   - **Functionality:** List of upcoming, active, and past exams.
   - **Buttons:** **`Select Examination`**, **`View Instructions`**, **`Start Examination`**, **`View Attempt History`**, **`Return to Dashboard`**.
3. **Live Examination Interface (`/student/exams/:examId/take`)**
   - **Functionality:** Question display, question navigation palette, **server-synchronized countdown timer**, **autosave** indicator, mark-for-review, auto-submit on deadline, retry/recovery on network drop.
   - **Buttons:** **`Previous`**, **`Next`**, **`Mark for Review`**, **`Clear Response`**, **`Save & Next`**, **`Review Answers`**, **`Submit Examination`**.
4. **Results & Attempt History (`/student/results/:attemptId`)**
   - **Functionality:** Total score, question-by-question breakdown, objective vs. subjective marks, topic/chapter/subject performance.
   - **Buttons:** **`View Detailed Solutions`**, **`Practice Weak Topics`**, **`Return to Dashboard`**.
5. **Approved Question Bank & Practice (`/student/bank`)**
   - **Functionality:** Browse approved questions & previous-year/important questions by Subject, Chapter, and Topic; practice mode with instant feedback.
   - **Buttons:** **`Select Subject`**, **`Select Chapter & Topic`**, **`Practice Questions`**, **`Check Answer`**, **`Return to Dashboard`**.
6. **Performance & AI Recommendations (`/student/performance`)**
   - **Functionality:** Subject/chapter/topic mastery charts, weak-topic identification, and AI-recommended practice sets with **explanation reasons**.
   - **Buttons:** **`Start Recommended Practice`**, **`View Why Recommended`**, **`Return to Dashboard`**.

---

## 7. Phased Project Building Plan

### Phase 1: Foundation & Multi-Tenant Core (Weeks 1–2)
- Initialize monorepo: `frontend/` (React + Vite + TS + Tailwind + TanStack Query + Zustand) and `backend/` (FastAPI + SQLAlchemy + Alembic + Pydantic).
- Set up Docker Compose (FastAPI, Celery worker, local Postgres/pgvector or Supabase, Redis, RabbitMQ, Nginx).
- Implement database schema, Alembic migrations, and **PostgreSQL RLS** policies for school isolation.
- Implement Auth (Argon2, JWT access/refresh, RBAC) and Admin CRUD (Schools, Users, Cross-School Grants, Audit Logs).

### Phase 2: Document Ingestion & AI/ML Pipeline (Weeks 3–4)
- Integrate Cloudflare R2 with file signature (magic bytes) & size validation.
- Build Celery + RabbitMQ async worker pipeline:
  - PyMuPDF text extraction + Tesseract/PaddleOCR fallback.
  - Regex question splitter + Gemini API fallback.
  - Sentence Transformers embedding generation → `pgvector` storage.
  - Logistic Regression classifier (board, subject, chapter, topic, difficulty) + confidence scores.
  - Semantic duplicate detector (cosine similarity threshold → flag only, never auto-delete).
- Build Teacher Upload, Correction, and HOD Approval (`Draft → Submitted → Approved/Rejected`) & Duplicate Review UIs.

### Phase 3: Board-Pattern Exam Engine & Evaluation (Weeks 5–6)
- Build Teacher Exam Builder (marks & chapter weightage assembly).
- Build Student Live Exam Interface with Redis-backed server timer, autosave, mark-for-review, idempotent submission, and auto-submit on deadline.
- Build Objective Answer-Key Auto-Scorer and Teacher Subjective Marking UI.
- Build Student Results, Attempt History, and Topic/Chapter/Subject Reports.

### Phase 4: Intelligent Recommendations & Observability (Week 7)
- Implement Cold-Start (syllabus-based) and Warm-Start (weak-topic) Recommendation Engine with explanation strings.
- Integrate Prometheus + Grafana metrics and Sentry error tracking.
- Configure GitHub Actions CI/CD pipeline.

### Phase 5: Acceptance Testing & Load Verification (Week 8)
- **AI/ML Evaluation:** Label ≥ 20 papers; verify **≥ 85%** question separation, **≥ 80%** subject/chapter accuracy, and report duplicate precision/recall.
- **Security & Workflow Tests (Pytest):** Verify cross-school RLS isolation, explicit content grants, HOD approval workflow, and timer/retry recovery.
- **Load Testing (Locust & k6):** Simulate **100 concurrent students** logging in, autosaving, and submitting simultaneously without failure.
