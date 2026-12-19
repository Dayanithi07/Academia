from celery import Celery
from app.core.config import settings

_celery = Celery("academia_backend", broker=settings.CELERY_BROKER_URL)


def dispatch_ingest_paper(paper_id: str, r2_object_key: str, school_id: str) -> str:
    """Enqueue background paper extraction/classification job on RabbitMQ."""
    task = _celery.send_task(
        "worker.tasks.ingest_paper.process_uploaded_paper",
        args=[paper_id, r2_object_key, school_id],
    )
    return str(task.id)
