import asyncio
import logging
import re
import sys
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

_REPO_ROOT = str(Path(__file__).resolve().parents[2])
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from jose import jwt
from prometheus_fastapi_instrumentator import Instrumentator
import sentry_sdk
from sentry_sdk.integrations.logging import LoggingIntegration
from sqlalchemy import text

from app.core.config import settings
from app.core.metrics import record_failure, set_degraded
from app.core.warmup import warm_up
from app.api.v1.router import api_router
from app.db.database import engine
from app.services import session_store

log = logging.getLogger("app.request")
if not log.handlers:  # uvicorn leaves application loggers at WARNING with no handler
    _handler = logging.StreamHandler()
    _handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    log.addHandler(_handler)
    log.setLevel(logging.INFO)
    log.propagate = False
_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
_READY_TIMEOUT_SECONDS = 5.0  # remote database and Valkey answer in 1-1.5 s on a warm pool

if settings.SENTRY_DSN.startswith("http"):
    sentry_sdk.init(
        dsn=settings.SENTRY_DSN,
        traces_sample_rate=0.2,
        integrations=[LoggingIntegration(capture_sentry_logs=True)],
    )

def _watch_sweeper(task: "asyncio.Task") -> None:
    """The sweeper loop should never end; count it if it dies with an error."""
    if not task.cancelled() and task.exception() is not None:
        record_failure("sweeper_error", type(task.exception()).__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    from app.core.production_checks import run_startup_checks

    run_startup_checks(settings)  # raises in production when the configuration is unsafe
    await warm_up()
    sweeper = None
    if settings.ENVIRONMENT != "test":
        from app.services.exam_sweeper import run_forever

        sweeper = asyncio.create_task(run_forever())
        sweeper.add_done_callback(_watch_sweeper)
    yield
    if sweeper:
        sweeper.cancel()


_is_prod = settings.ENVIRONMENT == "production"

app = FastAPI(
    title="Academia API",
    version="1.0.0",
    description="Multi-School Board Examination & Intelligent Question Bank Platform",
    docs_url=None if _is_prod else "/docs",
    redoc_url=None if _is_prod else "/redoc",
    openapi_url=None if _is_prod else "/openapi.json",
    lifespan=lifespan,
)


def _request_id(request: Request) -> str:
    supplied = request.headers.get("X-Request-ID", "")
    return supplied if _REQUEST_ID_RE.match(supplied) else uuid.uuid4().hex


def _user_id(request: Request) -> str | None:
    """The token's subject, for the log line only. Not verified: never use it for access control."""
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        return None
    try:
        return jwt.get_unverified_claims(token).get("sub")
    except Exception:
        return None


def _log_request(request: Request, status_code: int, started: float, request_id: str) -> None:
    log.info(
        "method=%s path=%s status=%s duration_ms=%.1f request_id=%s user_id=%s",
        request.method,
        request.url.path,
        status_code,
        (time.perf_counter() - started) * 1000,
        request_id,
        _user_id(request) or "-",
    )


@app.middleware("http")
async def security_headers_and_metrics_guard(request: Request, call_next):
    request_id = request.state.request_id = _request_id(request)
    started = time.perf_counter()
    if settings.ENVIRONMENT == "production" and request.url.path == "/metrics":
        response = JSONResponse(status_code=403, content={"detail": "Metrics disabled in production"})
    else:
        try:
            response = await call_next(request)
        except Exception:
            _log_request(request, 500, started, request_id)
            raise
    response.headers["X-Request-ID"] = request_id
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if settings.ENVIRONMENT == "production":
        response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    _log_request(request, response.status_code, started, request_id)
    return response

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID", "X-Total-Count"],
)

Instrumentator().instrument(app).expose(app, endpoint="/metrics", include_in_schema=False)
app.include_router(api_router, prefix="/api/v1")


@app.get("/", tags=["Health"])
async def root():
    return {"status": "ok", "service": "academia-api"}


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Ensure unhandled 500s pass through CORSMiddleware with a JSON payload."""
    request_id = getattr(request.state, "request_id", None) or _request_id(request)
    log.error("Unhandled error request_id=%s path=%s", request_id, request.url.path, exc_info=exc)
    record_failure("unhandled_exception", type(exc).__name__)
    headers = {"X-Request-ID": request_id}
    origin = request.headers.get("origin")
    if origin and (origin in settings.CORS_ORIGINS or "*" in settings.CORS_ORIGINS):
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Credentials"] = "true"
        headers["Vary"] = "Origin"
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error", "request_id": request_id},
        headers=headers,
    )


@app.get("/health", tags=["Health"])
async def health_check() -> dict[str, str]:
    """Liveness check for load balancers and container orchestrators."""
    return {"status": "ok", "service": "academia-api"}


async def _check_database() -> None:
    async with engine.connect() as conn:
        await conn.execute(text("SELECT 1"))


async def _check_valkey() -> None:
    await session_store._redis.ping()


@app.get("/ready", tags=["Health"])
async def readiness_check() -> JSONResponse:
    """Readiness: 200 only when the database and Valkey both answer within a short timeout."""

    async def probe(check) -> str:
        try:
            await asyncio.wait_for(check(), timeout=_READY_TIMEOUT_SECONDS)
            return "ok"
        except Exception:
            return "unavailable"

    database, valkey = await asyncio.gather(probe(_check_database), probe(_check_valkey))
    set_degraded("database", database != "ok")
    set_degraded("valkey", valkey != "ok")
    ready = database == "ok" and valkey == "ok"
    return JSONResponse(
        status_code=200 if ready else 503,
        content={"status": "ready" if ready else "unavailable", "database": database, "valkey": valkey},
    )
