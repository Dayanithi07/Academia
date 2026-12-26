# Persona UX test plan (F-10, F-11)

For an agent or person driving the app in a real browser (Antigravity or similar). The goal is not to
check that features work (the unit and E2E tests do that) but to feel the product as each kind of user
would and write down every point of friction.

## Ground rules

* Test ONLY against a local or staging stack seeded with demo data. Never the shared/production
  database, and never with real students' data. Demo accounts and the base URL come from the person who
  starts the run; do not look in `.env*` files and do not paste credentials into the findings.
* Use a fresh browser profile (or a private window) for each persona so earlier sessions do not help.
* Think aloud as the persona. Before each step write what you EXPECT to happen. After it, write what DID.
  A mismatch is a finding even if the app is technically correct.
* Do not read the code or the docs to find out how something works; a first-time user cannot.
  If you had to guess, that is a finding.
* Capture a screenshot for every finding (file name `F-<n>.png`). Note the exact URL and the clock time.
* Stop and report at once if you see another school's data, a stack trace, or a secret on screen (severity S0).

## What to record at every step

| Aspect | Look for |
|---|---|
| Friction | extra clicks, hidden actions, things you had to scroll or hunt for, double entry |
| Dead ends | a screen with no next action, a button that does nothing, no way back |
| Confusing copy | jargon, unclear labels, vague errors, mismatched wording between screens |
| Error messages | does it say what went wrong AND what to do; is a raw code or "Internal server error" shown |
| Loading states | blank screens, spinners with no end, content jumping, double spinners, no feedback after a click |
| Empty states | what a new account sees with no data; is the next step offered |
| Feedback | confirmation after save/submit/approve; can you tell it worked |
| Accessibility | keyboard-only path, focus visible, contrast, labels on inputs, zoom 200% |
| Trust | does anything make a student fear losing answers, or a teacher fear losing work |

## Severity scale

| Level | Meaning | Example |
|---|---|---|
| S0 | Security, data loss or wrong-person data | another school's exam visible; answers lost on submit |
| S1 | Blocks the persona's main task, no workaround | cannot start an exam; no way to submit to HOD |
| S2 | Task possible but painful or error-prone | confusing flow needing trial and error; misleading error |
| S3 | Annoyance, polish | alignment, wording, slow but works |
| S4 | Suggestion | nice-to-have |

## Findings table template

Copy into the report, one row per finding, ordered by severity.

| ID | Persona | Step | Severity | What you expected | What happened | Evidence (screenshot, URL) | Suggested fix |
|---|---|---|---|---|---|---|---|
| F-1 | | | | | | | |

End the report with: counts per severity, the five worst problems in the persona's own words, and one
sentence on whether this persona would manage the task alone.

## Personas and scripts

Routes below are for orientation; a first-time user starts at `/login` and follows the interface.

### P1. Admin (runs the platform, new to it)

1. Log in. Expectation: lands on a dashboard saying what needs attention. Note the first thing you read.
2. Open Schools. Find the demo school, open its details, return. Is the way back obvious?
3. Open Users. Find a teacher, check their status, try the search and filter. Create or approve a pending registration if one exists.
4. Open Content (approvals for papers shared publicly). Approve one and reject one with a reason. Is the effect visible afterwards?
5. Open Monitoring. Can you tell in 10 seconds whether the system is healthy? Which numbers are unexplained?
6. Log out. Is it clear you are logged out; does Back show private data?

### P2. HOD (reviews and approves)

1. Log in. Find what is waiting for you without asking anyone.
2. Open Submissions. Open one paper for review: can you read the original and the extracted questions side by side? Edit a question, see the question marked as changed.
3. Check for duplicates (Duplicates page). Resolve one: keep both, keep one, and read what each button promises.
4. Approve a paper you did not upload. Choose private vs public and read what each means. Reject another with feedback; is it clear the teacher will see your note?
5. Try to approve a paper you uploaded yourself (use the teacher account that uploaded it). Expect a clear refusal with a reason.
6. Open Reports. Can you answer "how is Class 12 Physics doing" from it?

### P3. Teacher (uploads, builds and grades exams)

1. Log in. Expectation: an obvious "upload a paper" action.
2. Upload paper: choose a PDF, fill in the form. Note every field you were unsure about. Try the wrong file type, a huge file and an empty form; judge the messages.
3. Extraction review (`/teacher/papers/:id/extract`): can you correct a question, change marks, see confidence and any "needs review" marker? Is it clear what happens to questions you ignore?
4. Submit to HOD. Expectation: a preview of what the HOD will see, a confirmation, a visible "Submitted" status.
5. After approval, open the Question Bank. Use the filters (subject, chapter, topic, marks, difficulty). Is "important question" and "previous year" marking visible? Export a PDF: preview it first, then download; check the school watermark and the footer text.
6. Build an exam (`/teacher/exams/new`): pick questions manually, then try auto-assemble with chapter weights (use a total that does not add to 100 and read the message). Set the schedule: opens, closes, duration. Try a closing time before the opening time. Publish.
7. While the exam is Live: try to open student scripts. Expectation: told clearly they open when the exam closes.
8. After it closes: open Evaluate, mark one script per question, add a remark, save a draft if offered, finalise. Find an appeal and resolve it.
9. Time yourself: how many clicks from login to a published exam?

### P4. Student (takes exams)

1. Log in as a student with a pending exam. Expectation: the exam is the first thing you see.
2. Open the exam. Instructions page (`/student/exams/:id/instructions`): read it as a stressed 16-year-old. Is the Start button disabled until you have read or ticked? Does it tell you about fullscreen, tab switching, time and what happens on a network drop?
3. Start. Allow fullscreen. Answer three questions, mark one for review, move back and forth. Is the timer always visible and trustworthy?
4. Autosave: reload the page mid-exam. Expectation: you return to the same question with answers kept and the same remaining time.
5. Integrity: switch to another tab, press Escape to leave fullscreen, try copy and paste. Read every warning: calm and clear, or frightening and vague? Note how many strikes remain and what happens at the limit.
6. Go offline for 30 seconds (browser devtools offline) then back online. Expectation: a visible offline notice, no lost answers, no duplicate submit.
7. Submit: read the confirmation dialog; double-click Submit on purpose. Expectation: one submission, a clear "submitted" screen.
8. Results (`/student/results`): see a not-yet-graded state, then (after a teacher grades) the marks, per-question remarks, confirm and appeal. Is appeal easy to find and explained?
9. Student question bank (`/student/bank`) and performance (`/student/performance`): can you tell what to practise next? Are recommendations explained?

### P5. Brand-new user (nobody has told them anything)

1. Open the site address only. What does the landing/login page say about what this is and who it is for?
2. Register (`/register`). Note each field, the role choice, the OTP step and the wording after submitting. Does it say what happens next and how long approval takes?
3. Try to log in before approval. Expectation: a message explaining why you cannot.
4. Forgot password: request a reset, then use the link (`/reset-password`). Try an expired or reused link and a weak password. Are the rules shown before you type?
5. First login after approval: is there any onboarding, tooltip or empty-state guidance?

### P6. Slow-network user

Use browser devtools to throttle to "Slow 3G" with 300 ms latency, and repeat: login, open question bank, upload a 5 MB PDF, start an exam, autosave, submit.

* Record the time to first meaningful content for each page. Over 5 s with no progress indicator is S2.
* Does any button stay clickable and cause a double action while a request is in flight?
* Are timeouts and retries explained ("still trying"), or does it fail silently?
* During the exam on Slow 3G: does the timer drift, do answers sync, is the submit retried safely?
* Does a half-loaded page ever show wrong or stale data (for example the previous user's name)?

### P7. Mobile width (360 x 740 and 768 x 1024)

Emulate a phone, then a tablet, and repeat the core task of each role: teacher builds an exam, student takes one, HOD approves.

* Is any content cut off, overlapping or only reachable by horizontal scroll? Are tap targets at least 44 px?
* Does the navigation collapse sensibly and can you always get back home?
* Dropdowns, date/time pickers and the PDF preview: usable with a thumb and a virtual keyboard open?
* Exam page: is the question, the answer box, the timer and Submit all reachable without zooming? Does rotating the phone lose anything?

### P8. Cross-cutting checks (any persona)

* Two accounts in two tabs of the same browser: log in as a teacher in tab 1 and a student in tab 2. Does tab 1 keep working? Log out in tab 2: does tab 1 stay logged in? (Known open design problem F-12; record the exact behaviour.)
* Back/forward buttons and deep links: open a deep link while logged out, log in, expect to land on it.
* Session expiry: leave a tab idle for the token lifetime; expectation is a graceful re-login without losing form data.
* Notifications: after each cross-role action (submit, approve, grade) does the other role see an in-app notification, and does it link to the right page?
* Language and tone: list any copy that is inconsistent (for example Paper/Resource/Document used interchangeably).

## Deliverable

`UX_FINDINGS_<date>.md` containing the findings table, severity counts, the persona summaries, and a list
of steps you could not complete and why. Do not fix code during a UX run; report only.

## Automation hook

`frontend/tests/persona/persona-smoke.spec.ts` is a Playwright skeleton that walks the first steps of
each persona and takes screenshots. It is skipped unless `PERSONA_BASE_URL` and the demo credentials
(`PERSONA_<ROLE>_EMAIL` / `PERSONA_<ROLE>_PASSWORD`) are provided in the environment, and it must be
pointed at a local or staging stack only.
