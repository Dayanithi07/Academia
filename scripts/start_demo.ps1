# Starts the backend for a local demo. Run the frontend separately: npm run dev (in frontend/).
# -Reset clears attempts and exams of the demo school, so students can take the tests again.
param([switch]$Reset)
$ErrorActionPreference = 'Stop'
$backend = Join-Path (Split-Path $PSScriptRoot -Parent) 'backend'
Set-Location $backend

$python = Join-Path $backend '.venv\Scripts\python.exe'
if (-not (Test-Path $python)) { python -m venv .venv }
& $python -m pip install -q -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Dependency install failed' }

# These override .env for this window only.
$env:ENVIRONMENT = 'development'
$env:CORS_ORIGINS = '["http://localhost:3000"]'
$env:PYTHONPATH = '.;..'

& $python -m alembic upgrade head
if ($LASTEXITCODE -ne 0) { throw 'Database migration failed' }
# DEMO_PASSWORD (env) sets the demo accounts' password; otherwise a random one is printed once.
$seedArgs = @('..\scripts\demo_seed.py')
if ($Reset) { $seedArgs += '--reset' }
& $python @seedArgs
if ($LASTEXITCODE -ne 0) { throw 'Demo data setup failed' }

& $python -m uvicorn app.main:app --port 8000
