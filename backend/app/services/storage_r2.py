import logging
import uuid
import boto3
from botocore.config import Config
from fastapi import HTTPException, status

from app.core.config import settings
from app.core.metrics import record_failure

log = logging.getLogger(__name__)
MAX_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB

ALLOWED_MAGIC_PREFIXES: dict[bytes, str] = {
    b"%PDF": "application/pdf",
    b"\x89PNG\r\n\x1a\n": "image/png",
    b"\xff\xd8\xff": "image/jpeg",
}


def validate_file_signature_and_size(content: bytes) -> str:
    """Validate file size (<= 25 MB) and magic-byte signature (PDF, PNG, JPG)."""
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty",
        )
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="File exceeds 25 MB maximum upload limit",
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
        client = boto3.client(
            "s3",
            endpoint_url=settings.R2_ENDPOINT_URL,
            aws_access_key_id=settings.R2_ACCESS_KEY_ID,
            aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
            config=Config(connect_timeout=10, read_timeout=30, retries={"max_attempts": 2}),
        )
        client.put_object(
            Bucket=settings.R2_BUCKET_NAME,
            Key=object_key,
            Body=content,
            ContentType=mime,
        )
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
        client = boto3.client(
            "s3",
            endpoint_url=settings.R2_ENDPOINT_URL,
            aws_access_key_id=settings.R2_ACCESS_KEY_ID,
            aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
            config=Config(connect_timeout=10, read_timeout=30, retries={"max_attempts": 2}),
        )
        resp = client.get_object(Bucket=settings.R2_BUCKET_NAME, Key=object_key)
        return resp["Body"].read()
    except Exception as exc:
        log.warning("R2 download failed (%s)", type(exc).__name__)
        record_failure("storage_failure", f"R2 download failed ({type(exc).__name__})")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Stored PDF file could not be retrieved.",
        ) from exc
