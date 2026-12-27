# Demo guide

## Before the demo (5 minutes)
1. `scripts/start_demo.ps1 -Reset` in one window. It runs migrations, reseeds the DPA demo school and starts the backend on :8000.
   The reset deletes DPA's exams and attempts and recreates the Physics/Maths/Chemistry exams, open from 10 minutes ago for 2 hours.
   Set `DEMO_PASSWORD` first to choose the shared demo password; otherwise a random one is printed once.
2. `npm run dev` in `frontend/` (opens on :3000).
3. Check `http://localhost:8000/ready` shows `database: ok` and `valkey: ok`.
4. Open one browser profile per role (sessions are per tab, but separate profiles are cleanest).

Do not run a bare `uvicorn app.main:app`: `.env` says `ENVIRONMENT=production`, so the startup checks refuse unsafe localhost config.

## Accounts (DPA school)
admin@dpa-cbse.edu.in · hod@dpa-cbse.edu.in · teacher@dpa-cbse.edu.in · student@dpa-cbse.edu.in
Second school (SXH): m.nair@sxh.edu.in (HOD), r.verma@sxh.edu.in (Teacher), a.iyer@sxh.edu.in (Student). Use SXH to show tenant isolation: none of DPA's data is visible there.

## Suggested walkthrough (about 12 minutes)
1. **Teacher: upload.** Upload a PDF. Point out the 50 MB limit shown under the file picker, the progress bar, and questions arriving classified by chapter and topic (model first, Gemini as fallback).
2. **Teacher: review and submit** the extracted questions; mark one Important (High).
3. **HOD: queue.** Approve the paper; show duplicates flagged, never auto-deleted.
4. **Teacher: build exam.** Set open/close times and the tab-switch policy; show the structure and mark-distribution panel; publish.
5. **Student: take the exam.** Instructions page, fullscreen prompt, a tab switch gets logged and warned.
6. **Teacher: scripts.** Locked until the exam closes (this is intentional); show the lock message.
7. **Student: bank and recommendations.** Filter subject, chapter, topic; download the PDF (school watermark, "Powered by Academia" footer); show recommendations with reasons.
8. **Admin: schools, users, monitoring, audit log.**

## If something goes wrong
- Login fails with a database error: the database is behind the code. Run `alembic upgrade head` (needs the owner's approval on the shared database).
- No live exam for the student: rerun `start_demo.ps1 -Reset`, or create one from the teacher's Build Exam page.
- Gemini quota exhausted: set `GEMINI_API_KEY_FALLBACK`; extraction and classification try it automatically. Rule-based extraction and the local classifier still work without Gemini.
- Valkey down: the app keeps working (login falls back to a short cooldown), caching is just slower.
