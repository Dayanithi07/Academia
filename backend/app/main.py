import sys
from contextlib import asynccontextmanager
from pathlib import Path

_REPO_ROOT = str(Path(__file__).resolve().parents[2])
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from prometheus_fastapi_instrumentator import Instrumentator
import sentry_sdk
from sentry_sdk.integrations.logging import LoggingIntegration

from app.core.config import settings
from app.core.warmup import warm_up
from app.api.v1.router import api_router

if settings.SENTRY_DSN.startswith("http"):
    sentry_sdk.init(
        dsn=settings.SENTRY_DSN,
        traces_sample_rate=0.2,
        integrations=[LoggingIntegration(capture_sentry_logs=True)],
    )

@asynccontextmanager
async def lifespan(_: FastAPI):
    await warm_up()
    yield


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


@app.middleware("http")
async def security_headers_and_metrics_guard(request: Request, call_next):
    if settings.ENVIRONMENT == "production" and request.url.path == "/metrics":
        return JSONResponse(status_code=403, content={"detail": "Metrics disabled in production"})
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    return response

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

Instrumentator().instrument(app).expose(app, endpoint="/metrics", include_in_schema=False)
app.include_router(api_router, prefix="/api/v1")


@app.get("/", tags=["Health"])
async def root():
    return {"status": "ok", "service": "academia-api"}


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Ensure unhandled 500s pass through CORSMiddleware with a JSON payload."""
    return JSONResponse(status_code=500, content={"detail": "Internal server error"})


@app.get("/health", tags=["Health"])
async def health_check() -> dict[str, str]:
    """Liveness check for load balancers and container orchestrators."""
    return {"status": "ok", "service": "academia-api"}
