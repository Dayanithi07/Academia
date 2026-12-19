FROM python:3.11-slim

WORKDIR /srv

RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr \
    libgl1 \
    libglib2.0-0 \
    && rm -rf /var/lib/apt/lists/*

COPY worker/requirements.txt ./requirements.txt
COPY worker/requirements-ml.txt ./requirements-ml.txt
RUN pip install --no-cache-dir -r requirements-ml.txt

COPY worker ./worker
COPY ai_engine ./ai_engine

CMD ["celery", "-A", "worker.celery_app:celery_app", "worker", "--loglevel=info"]
