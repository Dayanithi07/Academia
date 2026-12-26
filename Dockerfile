FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HOME=/home/user

RUN apt-get update && apt-get install -y --no-install-recommends \
    tesseract-ocr \
    libgl1 \
    build-essential \
    libpq-dev \
    && rm -rf /var/lib/apt/lists/*

RUN groupadd -g 1000 user && useradd -m -u 1000 -g 1000 user

WORKDIR /app

# Install Python dependencies system-wide (root)
COPY --chown=user:user backend/requirements.txt ./backend/requirements.txt
COPY --chown=user:user worker/requirements.txt ./worker/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt -r worker/requirements.txt

USER user

# Copy repository
COPY --chown=user:user . /app

EXPOSE 7860
HEALTHCHECK --interval=30s --timeout=8s --start-period=60s --retries=3 \
    CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:7860/ready', timeout=6).status == 200 else 1)"
CMD ["/app/start.sh"]
