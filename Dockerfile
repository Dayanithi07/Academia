FROM python:3.12-slim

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

# Pre-cache SentenceTransformer weights as the runtime user
# (weights land in $HOME/.cache and ship inside the image)
USER user
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('all-MiniLM-L6-v2')"

# Copy repository
COPY --chown=user:user . /app

EXPOSE 7860
CMD ["/app/start.sh"]
