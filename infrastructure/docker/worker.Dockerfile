FROM python:3.11-slim

WORKDIR /srv

COPY worker/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir --default-timeout=300 --retries 5 -r requirements.txt

COPY worker ./worker
COPY ai_engine ./ai_engine
COPY backend/app ./backend/app

CMD ["celery", "-A", "worker.celery_app:celery_app", "worker", "--loglevel=info", "--concurrency=2"]
