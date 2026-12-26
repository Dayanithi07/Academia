# Build from the REPOSITORY ROOT: docker build -f infrastructure/docker/backend.Dockerfile .
# (the API imports ai_engine, which lives outside backend/).
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq5 \
    curl \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -g 1000 app && useradd -m -u 1000 -g 1000 app

WORKDIR /srv/backend

# Distinct path so it can never collide with the worker requirements file.
COPY backend/requirements.txt /tmp/backend-requirements.txt
RUN pip install -r /tmp/backend-requirements.txt

# app.main puts the repo root (/srv) on sys.path, so ai_engine must sit at /srv/ai_engine.
# It carries data/syllabus_cbse.json and models/syllabus_lr.joblib used by the classifier.
COPY --chown=app:app backend/app ./app
COPY --chown=app:app backend/alembic ./alembic
COPY --chown=app:app backend/alembic.ini ./alembic.ini
COPY --chown=app:app ai_engine /srv/ai_engine

USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=8s --start-period=30s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8000/ready || exit 1
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
