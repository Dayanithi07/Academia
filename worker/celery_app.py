import os
import ssl

from celery import Celery

redis_url = os.getenv("REDIS_URL", "redis://redis:6379/1")

ssl_options = {}
if redis_url.startswith("rediss://"):
    ssl_options = {"ssl_cert_reqs": ssl.CERT_NONE}

celery_app = Celery(
    "academia_ai_worker",
    broker=redis_url,
    backend=redis_url,
    include=[
        "worker.tasks.ingest_paper",
    ],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    worker_prefetch_multiplier=1,
    broker_use_ssl=ssl_options,
    redis_backend_use_ssl=ssl_options,
)
