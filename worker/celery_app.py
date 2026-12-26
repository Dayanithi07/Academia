import os
import ssl

from celery import Celery

redis_url = os.getenv("REDIS_URL", "redis://redis:6379/1")



def build_ssl_options(url: str) -> dict:
    """TLS options for rediss:// URLs: the server certificate is always verified.

    Uses the system CA store, or the bundle in REDIS_SSL_CA_CERTS when set. Plain redis://
    (local development) needs no options.
    """
    if not url.startswith("rediss://"):
        return {}
    options: dict = {"ssl_cert_reqs": ssl.CERT_REQUIRED}
    ca_certs = os.getenv("REDIS_SSL_CA_CERTS")
    if ca_certs:
        options["ssl_ca_certs"] = ca_certs
    return options


ssl_options = build_ssl_options(redis_url)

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
