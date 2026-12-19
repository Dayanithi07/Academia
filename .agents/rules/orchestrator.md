---
description: Master Orchestrator protocol for delegating multi-file coding to Kilo CLI and OpenCode CLI free models while keeping planning, diff auditing, and verification in Antigravity.
---

# Academia Master Orchestrator Rules

1. **Role Separation:**
   - **Antigravity (Master Orchestrator):** Plans tasks, defines strict file scopes and API/RLS contracts, handles small targeted edits directly, audits `git diff`, and runs build/lint/test verification (`tsc --noEmit`, `vite build`, `pytest`, `alembic`).
   - **Kilo CLI (`kilo`) — Primary Coding Worker:** Heavy multi-file implementation, complex logic/SQL/RLS, debugging, and boilerplate generation via free models.
   - **OpenCode CLI (`opencode`) — Secondary Fallback & Parallel Worker:** Runs parallel non-overlapping tasks (e.g., `ai_engine/`, `worker/`, `tests/`) or takes over immediately if Kilo hits rate limits.

2. **Verified Free Model Routing Policy:**
   - **Kilo Primary (Complex logic, SQL/RLS, debugging):** `kilo/nvidia/nemotron-3.5-super-vl:free` (backup: `kilo/nvidia/nemotron-3-ultra-550b-a55b:free`)
   - **Kilo Primary (UI, boilerplate, endpoints, tests):** `kilo/nvidia/nemotron-3.5-lightning:free` or `kilo/kilo-auto/free`
   - **OpenCode Parallel / Fallback (Fast coding & endpoints):** `opencode/deepseek-v4.1-flash-free`
   - **OpenCode Parallel / Fallback (SQL / Backend / RLS):** `openrouter/particle-ai/particle-1:free` or `opencode/nemotron-3.5-super-vl-free`
   - **Small targeted single-file edits:** Handle directly in Antigravity without spinning up external agent loops.

3. **Mandatory 4-Step Orchestration Loop (`/kilo-worker`):**
   - **Plan:** Break the feature into isolated sub-tasks with explicit target file paths and zero cross-task folder overlap.
   - **Delegate (Sequential):** Run **one `kilo run` at a time** (`kilo run "<subtask + file paths>" --model <model_id> --auto`)—never run two `kilo run` processes concurrently on the same account (prevents `Another Kilo account operation is running`).
   - **Audit:** Run `git diff` / `git status` immediately after each worker finishes to verify changes, check security/RLS invariants, and catch unintended edits or deletions.
   - **Verify:** Run the relevant build/typecheck/test command (`npm run lint`, `npm run build`, `pytest`, or Python import checks) and resolve any errors before marking complete.

4. **Academia Architecture & Security Invariants:**
   - Enforce backend 4-layer rule: `api/v1/endpoints/ -> services/ -> repositories/ -> models/` (never create `crud/`).
   - Never expose `.env*` secrets or real API keys to free-tier workers (`.kilocodeignore` must remain active).
   - Never send answer keys (`correct_option`, `model_answer`) in live student exam responses.
   - Duplicate detection flags pairs for HOD review only—never auto-delete questions.

5. **Open Defects Before New Features:**
   - Read `docs/architecture/DEFECT_REGISTER.md` at the start of every session.
   - Close **Critical** items (C1–C7) before frontend wiring or new phase work. Checklist `[x]` means the files exist, not that those defects are fixed.
   - One defect (or one coupled cluster) per worker task. Name the register ID and the target files in the prompt. Add a regression test before marking the row done.
