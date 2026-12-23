---
title: Academia
emoji: 👀
colorFrom: red
colorTo: blue
sdk: gradio
sdk_version: 6.34.0
python_version: '3.12'
app_file: app.py
pinned: false
license: mit
short_description: Multi-School Board Examination & Intelligent Question Bank P
---

# Academia

Multi-School Board Examination & Intelligent Question Bank Platform.

## Deployment & Environment Reminder

> **Important (Server Builds & Deployments):** Always set `SENTRY_DSN` in your server environment / secrets before building or deploying so backend and worker error tracking is active:
>
> ```env
> SENTRY_DSN="https://3d679f55ed520ac88820acfd06da80ec@o4512646766657536.ingest.de.sentry.io/4512646821052496"
> ```
>
> See `.env.example` for all required environment variables (`DATABASE_URL`, `REDIS_URL`, `JWT_SECRET_KEY`, `R2_*`, `GEMINI_API_KEY`, `SENTRY_DSN`).

## Local Docker Development

```bash
docker compose up -d postgres redis
docker compose build worker
docker compose up -d worker
```
