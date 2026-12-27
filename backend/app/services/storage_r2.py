import logging
import re
from functools import lru_cache
import uuid
import boto3
from botocore.config import Config
from botocore.exceptions import ClientError
from fastapi import HTTPException, status

from app.core.config import settings
from app.core.metrics import record_failure

log = logging.getLogger(__name__)
MAX_UPLOAD_MB = 50
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024  # keep in sync with frontend/src/lib/uploadLimits.ts
_B2_REGION_RE = re.compile(r"s3\.([a-z0-9-]+)\.backblazeb2\.com", re.IGNORECASE)


def _strip_expect_header(request, **_kwargs) -> None:
    # Backblaze B2 drops/misparses `Expect: 100-continue` on PutObject in urllib3.
    request.headers.pop("Expect", None)


@lru_cache(maxsize=1)
def _build_s3_client():
    """One shared client: building it per call costs a TLS handshake and credential setup."""
    endpoint = settings.R2_ENDPOINT_URL or ""
    match = _B2_REGION_RE.search(endpoint)
    region = match.group(1) if match else "auto"
    client = boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=settings.R2_ACCESS_KEY_ID,
        aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
        region_name=region,
        config=Config(
            connect_timeout=10,
            read_timeout=120,
            max_pool_connections=20,
            retries={"max_attempts": 2},
            signature_version="s3v4",
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
        ),
    )
    if hasattr(client, "meta") and hasattr(client.meta, "events"):
        client.meta.events.register("before-send.s3.PutObject", _strip_expect_header)
    return client

ALLOWED_MAGIC_PREFIXES: dict[bytes, str] = {
    b"%PDF": "application/pdf",
    b"\x89PNG\r\n\x1a\n": "image/png",
    b"\xff\xd8\xff": "image/jpeg",
}


def validate_file_signature_and_size(content: bytes) -> str:
    """Validate file size (<= MAX_UPLOAD_MB) and magic-byte signature (PDF, PNG, JPG)."""
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty",
        )
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds {MAX_UPLOAD_MB} MB maximum upload limit",
        )
    for prefix, mime in ALLOWED_MAGIC_PREFIXES.items():
        if content.startswith(prefix):
            return mime
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Invalid file signature. Only PDF, PNG, and JPG files are allowed.",
    )


def upload_to_r2(content: bytes, filename: str, school_id: str) -> str:
    """Upload validated paper bytes to private Cloudflare R2 bucket and return object key."""
    mime = validate_file_signature_and_size(content)
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "bin"
    object_key = f"schools/{school_id}/papers/{uuid.uuid4()}.{ext}"

    if not settings.R2_ENDPOINT_URL or not settings.R2_ACCESS_KEY_ID:
        log.error("R2 storage is not configured; refusing to create a paper without its file")
        record_failure("storage_failure", "R2 storage is not configured")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="File storage is not available right now. Please try again later.",
        )

    try:
        client = _build_s3_client()
        client.put_object(
            Bucket=settings.R2_BUCKET_NAME,
            Key=object_key,
            Body=content,
            ContentType=mime,
        )
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", type(exc).__name__)
        log.error("R2/B2 upload failed (%s)", code)
        record_failure("storage_failure", f"R2 upload failed ({code})")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The file could not be stored. Please try again later.",
        ) from exc
    except Exception as exc:
        log.error("R2 upload failed (%s)", type(exc).__name__)
        record_failure("storage_failure", f"R2 upload failed ({type(exc).__name__})")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The file could not be stored. Please try again later.",
        ) from exc
    return object_key


def download_from_r2(object_key: str) -> bytes:
    """Download stored paper/resource bytes from Cloudflare R2."""
    if not settings.R2_ENDPOINT_URL or not settings.R2_ACCESS_KEY_ID:
        record_failure("storage_failure", "R2 storage is not configured")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="File storage is not available right now. Please try again later.",
        )
    try:
        client = _build_s3_client()
        resp = client.get_object(Bucket=settings.R2_BUCKET_NAME, Key=object_key)
        return resp["Body"].read()
    except Exception as exc:
        log.warning("R2 download failed (%s)", type(exc).__name__)
        record_failure("storage_failure", f"R2 download failed ({type(exc).__name__})")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored PDF file could not be retrieved.",
        ) from exc


def delete_from_r2(object_key: str) -> None:
    """Best-effort cleanup of an orphaned R2/B2 object if post-upload validation fails."""
    if not settings.R2_ENDPOINT_URL or not settings.R2_ACCESS_KEY_ID or not object_key:
        return
    try:
        _build_s3_client().delete_object(Bucket=settings.R2_BUCKET_NAME, Key=object_key)
    except Exception as exc:
        log.warning("R2 cleanup delete failed (%s)", type(exc).__name__)
