from celery import Celery
from app.core.config import settings
from app.core.metrics import record_failure

_celery = Celery("academia_backend", broker=settings.CELERY_BROKER_URL)


class DispatchError(RuntimeError):
    """The ingest job could not be queued. Callers must surface this, never swallow it."""


def dispatch_ingest_paper(paper_id: str, r2_object_key: str, school_id: str) -> str:
    """Enqueue background paper extraction/classification job on RabbitMQ.

    Raises ``DispatchError`` when the broker is unreachable or rejects the message, so the
    caller can fail the request instead of leaving a paper that will never be processed.
    """
    try:
        task = _celery.send_task(
            "worker.tasks.ingest_paper.process_uploaded_paper",
            args=[paper_id, r2_object_key, school_id],
            retry=False,
        )
    except Exception as exc:
        record_failure("task_dispatch_failure", detail=str(exc))
        raise DispatchError("Could not queue the paper for processing") from exc
    return str(task.id)
