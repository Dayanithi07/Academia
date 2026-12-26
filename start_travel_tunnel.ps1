# Starts local FastAPI backend + Vite frontend and exposes port 3000 via localhost.run SSH tunnel.
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$backend = Join-Path $root 'backend'
$frontend = Join-Path $root 'frontend'

Write-Host 'Starting FastAPI backend on http://localhost:8000 ...' -ForegroundColor Cyan
Start-Process powershell -ArgumentList @(
  '-NoExit',
  '-Command',
  "Set-Location '$backend'; `$env:ENVIRONMENT='development'; `$env:CORS_ORIGINS='[`"http://localhost:3000`"]'; `$env:PYTHONPATH='.;..'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload"
)

Write-Host 'Starting Vite frontend on http://localhost:3000 ...' -ForegroundColor Cyan
Start-Process powershell -ArgumentList @(
  '-NoExit',
  '-Command',
  "Set-Location '$frontend'; npm run dev -- --host 0.0.0.0 --port 3000"
)

Start-Sleep -Seconds 3
Write-Host 'Opening public travel tunnel (https://*.lhr.life) -> http://localhost:3000 ...' -ForegroundColor Green
ssh -R 80:localhost:3000 -o StrictHostKeyChecking=no -o ServerAliveInterval=30 nokey@localhost.run
