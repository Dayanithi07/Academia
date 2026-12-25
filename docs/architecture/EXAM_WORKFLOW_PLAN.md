# Strict examination workflow — plan

Goal: an exam that behaves like a real, invigilated exam: scheduled, eligibility-checked, timed by the
server, tamper-evident, auto-closed, graded in a controlled way, and released only when the school says so.
Status: **plan only, nothing built yet.** Findings come from `exam_service.py`, `exam_timer.py`,
`models/exam.py`, `schemas/exam.py` and the live exam screens as of 2026-12-23.

## 1. What is wrong today

| # | Gap | Evidence | Consequence |
| :-- | :--- | :--- | :--- |
| 1 | The deadline lives only in Valkey | `exam_timer.set_exam_deadline` (TTL = duration + 1 h) | If the key is lost, `start` returns `deadline or now`, and `submit` has no deadline at all: unlimited time. |
| 2 | Late answers still count | `submit_exam` only clamps `submitted_at`, then scores every answer | A student can submit hours late with full marks. Autosave also ignores the deadline. |
| 3 | No server-side auto-submit | Closing depends on the browser | Closing the tab leaves an attempt "In Progress" forever. |
| 4 | No schedule window | `Exam.status` is set by hand (`Scheduled`/`Live`/`Completed`) | No start/end time, no late-entry rule, no automatic close. |
| 5 | No eligibility | `start_exam` checks the school only; users have no class or section | Any student in the school can open any live exam, including another class's. |
| 6 | Double start race | One-attempt rule is a Python loop; `idempotency_key` contains `uuid4()` | Two quick requests create two attempts. |
| 7 | Questions are not frozen | `questions_for` re-reads the bank at start **and at submit**; an exam with no selection means "all approved" | Editing or taking down a question changes live scoring and past results. |
| 8 | Same order for everyone | No shuffle | Easy to copy from a neighbour. |
| 9 | Results and answers appear instantly | Review is open after submit | Early finishers can leak answers to those still writing. |
| 10 | Exam questions can be practised | `/question-bank` shows students the same approved questions | The exam paper can be read in advance. |
| 11 | No integrity record | No tab-switch, fullscreen, reconnect or device events | Nothing to review when cheating is suspected. |
| 12 | No invigilation | Teacher sees scripts only after submission | No live roster, no force-submit, no time extension, no reset. |
| 13 | Autosave is volatile | Valkey only, 24 h | A cache flush loses answers. |
| 14 | `active_takers` never updated | Column exists, nothing writes it | The monitoring tile is meaningless; no concurrency cap. |
| 15 | MCQ only, one flat score | `correct_option` match; the teacher types one total | No negative marking, sections, partial credit or per-question subjective marks. |

## 2. Target lifecycle

```
Exam:     Draft -> Scheduled -> Open -> Closed -> Evaluated -> Results Published
                       \-> Cancelled                    (reopen only through an audited action)
Attempt:  Not started -> In Progress -> Submitted (student | auto at deadline | forced by teacher)
                                         -> Evaluated -> Published
```

Rules the server enforces, never the browser:

1. **Window.** An exam has `opens_at`, `closes_at`, `duration_minutes`, and `late_entry_minutes` (0 = none).
   Start is allowed only while Open and within late entry. A student's deadline is
   `min(started_at + duration + extension, closes_at)`, stored **in the database** on the attempt.
2. **Eligibility.** Student `class_level` and `section` (new columns) must match the exam's target
   classes/sections, optional access code, and the student must be Active.
3. **One attempt, one session.** A unique constraint on `(exam_id, student_id)`. The attempt is bound to
   the session that started it; a second device gets a clear refusal (and an event) unless the teacher
   releases the attempt.
4. **Frozen paper.** Publishing copies the question stems, options, marks and answers into
   `exam_questions` (a snapshot). Scoring and review read only the snapshot.
5. **Per-student order.** Question and option order are shuffled with a seed stored on the attempt, so
   reloads and resumes show the same order and review maps back correctly.
6. **Hard deadline.** Autosave and submit after the deadline plus a small grace (30 s, for network delay)
   are rejected; answers saved before the deadline are kept.
7. **Auto-submit.** A sweeper (Celery beat or an API background task every 30 s) submits every attempt past
   its deadline from the saved answers, marking it `auto`. It must be idempotent and safe to run on several workers.
8. **Durable autosave.** Autosave goes to Valkey for speed and is flushed to the database every N saves and
   on every submit, so losing Valkey loses seconds, not the exam.
9. **Release control.** Scores and answer review stay hidden until the exam is Closed **and** the teacher
   publishes results (or an auto-release time passes). Students see "Submitted" only.
10. **Embargo.** Questions in an exam that is not yet Closed are hidden from the student question bank.
11. **Marking scheme.** Per-exam negative marking, per-question marks, sections with optional
    attempt limits, and a clear unanswered policy.

## 3. Integrity and invigilation

- **Event log** (`attempt_events`): started, resumed, tab hidden/visible, fullscreen exit, copy/paste/
  right-click attempts, network offline/online, second-device attempt, autosave gaps, submitted/auto/forced.
  The browser reports them; the server timestamps and stores them. A warning count is shown to the student
  and a risk summary to the teacher. Policy per exam: *warn only*, *warn and flag*, or *auto-submit after N
  violations*.
- **Live monitor** for the teacher/HOD: roster (not started / in progress / submitted), time left, last
  activity, violation count; actions **extend time (per student or all)**, **force submit**, **release
  attempt (second device)**, **reset attempt**. Every action asks for a reason and writes an audit entry
  and a notification.
- **Student experience:** instructions page, device check, countdown lobby until `opens_at`, fullscreen
  request, question palette with answered/marked states, offline buffer with retry, a submit
  confirmation listing unanswered questions, and a clear "time is up, your answers were submitted" screen.
  Timer uses the server clock offset returned by start/autosave.
- **Not promised:** camera or screen proctoring. State this to schools.

## 4. Grading and results

- Attempt answers become rows (`attempt_answers`) with `awarded_marks`, `graded_by`, `graded_at`.
- MCQ is auto-graded from the snapshot. Short/long answers get a rubric and a score per question in the
  Evaluate Scripts screen (AI-suggested marks can be added later, always reviewable).
- Re-evaluation: a student requests it, the HOD approves, every mark change is versioned and audited.
- Two-stage release: teacher marks results **Ready**, HOD **Publishes** (matches the paper approval flow).
- Results export (CSV/PDF), item analysis (difficulty and discrimination per question) after close.

## 5. Data model changes (one Alembic migration series, written first, applied only with your approval)

| Table | Change |
| :--- | :--- |
| `users` | `class_level`, `section` (nullable; required for students) |
| `exams` | `opens_at`, `closes_at`, `late_entry_minutes`, `target_classes`/`sections`, `access_code_hash`, `negative_marking`, `violation_policy`, `results_status`, `published_at`; widen the status check to the new states |
| `exam_questions` (new) | snapshot of each question: `exam_id`, `position`, stem, options, marks, correct answer, section |
| `exam_attempts` | `deadline_at`, `extension_minutes`, `session_id`, `shuffle_seed`, `submit_reason` (`student`/`auto`/`forced`), unique `(exam_id, student_id)` |
| `attempt_answers` (new) | per-question answer, `awarded_marks`, grader, timestamps |
| `attempt_events` (new) | event type, timestamp, details, attempt id |
| `exam_audit` | reuse `audit_logs` with actions such as `exam.extend_time`, `exam.force_submit`, `exam.reset_attempt` |

## 6. Delivery phases

| Phase | Content | Why first |
| :--- | :--- | :--- |
| **P0 Correctness** | Deadline in the DB, hard deadline on autosave/submit, auto-submit sweeper, unique attempt, question snapshot, student class/section and eligibility, durable autosave | Closes the gaps that let a student exceed time, double-start or change scoring. Each is a small, testable change. |
| **P1 Lifecycle** | Window and states, schedule UI, countdown lobby, results release workflow, bank embargo | Makes it a real scheduled exam. |
| **P2 Integrity** | Event log, violation policy, shuffle, live monitor with extend/force-submit/release/reset, audit and notifications | What invigilation needs. |
| **P3 Marking** | Negative marking, sections, per-question subjective marks and rubric, re-evaluation, item analysis | Depth of grading. |
| **P4 Scale** | Concurrency cap (`active_takers`), load test (500 simultaneous starts and submits), Valkey and DB pool sizing, SLO dashboards | Proves it at exam-day load. |

## 7. Tests required before each phase ships

- State-machine tests for every allowed and refused transition.
- Concurrency: 20 parallel starts for one student give exactly one attempt; parallel submits are idempotent.
- Time: a frozen-clock test for deadline, grace, late entry, extension; auto-submit of an abandoned attempt.
- Failure: Valkey flushed mid-exam still gives the correct deadline and recovers answers.
- Tenancy: another school or class cannot start, autosave, submit, monitor or grade.
- Playwright: the full student flow including reload mid-exam, offline resume and timeout.
- Load: the P4 scenario with a p95 budget for start and submit.

## 8. Decisions needed from you

1. **Student class and section:** may we add `class_level` and `section` to users and require them (the sign-up form already asks for the class)?
2. **Late entry and grace defaults** (suggested: late entry 10 minutes, deadline grace 30 seconds).
3. **Violation policy default** (suggested: warn and flag; auto-submit only when the teacher opts in).
4. **Result release:** teacher-only, or teacher marks Ready and HOD publishes (suggested).
5. **Scope of proctoring:** confirm browser-event integrity only, no camera.
6. **Migration timing:** the migration series changes exam tables on your shared Aiven database; confirm when it may be applied.

## Status: schedule, closing and integrity (migration 0011, applied)
- `exams.opens_at/closes_at/violation_policy/max_violations`, `exam_attempts.deadline_at/submit_reason/violation_count`, new `attempt_events` (RLS on school_id).
- A student's deadline is `min(start + duration, closes_at)`, stored on the attempt. Status is computed from the clock (`effective_status`).
- Open attempts are finalised from the autosave when read by the teacher's scripts list and by a 30 s sweeper (`services/exam_sweeper.py`, started in the app lifespan); a "Scripts ready" notification is sent once per exam (Valkey NX key).
- Late submits after a 30 s grace use only what was autosaved. Grading is refused until the window closes.
- Integrity: `POST /student/exams/{id}/events` (own, open attempt only; fixed event kinds; 200 per attempt cap), `GET /teacher/exams/{id}/integrity`. Only `tab_hidden` and `fullscreen_exit` count; `auto_submit` policy closes the attempt at the limit.
- Browsers cannot prevent alt-tab or a second device, and iOS has no page fullscreen: those are recorded or logged as `fullscreen_denied`, not blocked.
