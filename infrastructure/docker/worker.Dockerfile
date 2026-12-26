# Build from the REPOSITORY ROOT: docker build -f infrastructure/docker/worker.Dockerfile .
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN apt-get update && apt-get install -y --no-install-recommends libpq5 \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -g 1000 app && useradd -m -u 1000 -g 1000 app

WORKDIR /srv

COPY worker/requirements.txt /tmp/worker-requirements.txt
RUN pip install --default-timeout=300 --retries 5 -r /tmp/worker-requirements.txt
# The classifier model needs these at inference time (not in worker/requirements.txt).
RUN pip install "scikit-learn>=1.5.0" "joblib>=1.4.0"

COPY --chown=app:app worker ./worker
COPY --chown=app:app ai_engine ./ai_engine
COPY --chown=app:app backend/app ./backend/app

USER app
HEALTHCHECK --interval=60s --timeout=20s --start-period=60s --retries=3 \
    CMD celery -A worker.celery_app:celery_app inspect ping -t 15 || exit 1
CMD ["celery", "-A", "worker.celery_app:celery_app", "worker", "--loglevel=info", "--concurrency=2"]
