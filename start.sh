#!/usr/bin/env bash
set -euo pipefail

cd /app/backend
alembic upgrade head

cd /app
celery -A worker.celery_app worker --loglevel=info --concurrency=1 --max-tasks-per-child=10 &

exec uvicorn app.main:app --host 0.0.0.0 --port 7860
