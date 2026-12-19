---
description: Delegate heavy multi-file coding sub-tasks to Kilo CLI free models using the Plan -> Delegate -> Audit -> Verify orchestration loop.
---

# `/kilo-worker` — Kilo CLI Orchestration Workflow

Follow these exact 4 steps whenever implementing a feature or module in **Academia**:

## Step 1: Plan
1. Read `docs/architecture/DEFECT_REGISTER.md` first. If any **Critical** row is still open, that row is the next task. Otherwise read `docs/architecture/IMPLEMENTATION_CHECKLIST.md` and `docs/architecture/BACKEND_BUILD_PLAN.md`.
2. Break the work into isolated sub-tasks with **explicit target file paths** and clear acceptance criteria (e.g., exact models, endpoints, or React components).
3. Ensure no secrets or `.env*` paths are referenced in prompts.

## Step 2: Delegate
Run Kilo CLI non-interactively with `--auto`, selecting the appropriate free model:
- **Complex logic / SQL / RLS / Debugging:**
  ```powershell
  kilo run "<subtask + explicit target file paths + invariants>" --model kilo/nvidia/nemotron-3.5-super-vl:free --auto
  ```
- **UI / Boilerplate / Endpoints / Tests (Kilo):**
  ```powershell
  kilo run "<subtask + explicit target file paths + invariants>" --model kilo/nvidia/nemotron-3.5-lightning:free --auto
  ```
- **Parallel / Fallback Worker (OpenCode CLI — zero folder overlap with Kilo):**
  ```powershell
  opencode run "<subtask + explicit target file paths + invariants>" --model opencode/deepseek-v4.1-flash-free --auto
  ```
  *(For SQL/DB heavy OpenCode fallback: `--model openrouter/particle-ai/particle-1:free` or `--model opencode/nemotron-3.5-super-vl-free`.)*

## Step 3: Audit
Inspect every change before trusting it:
```powershell
git status -s
git diff
```
Check for:
- Unintended file deletions or edits outside the target file paths.
- Adherence to `endpoints -> services -> repositories -> models` (no `crud/`).
- Proper PostgreSQL RLS tenant filtering, Argon2/JWT checks, and no leaked answer keys.

## Step 4: Verify
Run the matching verification commands and fix any errors (using Antigravity for small 1-2 line fixes or `nemotron-3.5-super-vl:free` for multi-file debugging):
- **Frontend:** `cd frontend; npm run lint; npm run build`
- **Backend Imports / Tests:** `.\backend\.venv\Scripts\python.exe -m pytest backend/tests` (or import check)
- **Worker Imports:** `.\worker\.venv\Scripts\python.exe -c "import worker.celery_app"`
- Mark the completed item `[x]` in `docs/architecture/IMPLEMENTATION_CHECKLIST.md`.
