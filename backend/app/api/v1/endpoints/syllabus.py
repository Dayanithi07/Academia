"""Read-only syllabus tree (board -> class -> subject -> chapter -> topics) for pickers and filters."""

import hashlib
import json
from functools import lru_cache

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse

from app.dependencies.auth import CurrentUser, get_current_user

router = APIRouter(prefix="/syllabus", tags=["Syllabus"])


@lru_cache(maxsize=1)
def _payload() -> tuple[dict, str]:
    from ai_engine.classification.syllabus import load_syllabus

    body = load_syllabus().outline()
    etag = '"' + hashlib.sha1(json.dumps(body, sort_keys=True).encode()).hexdigest()[:16] + '"'
    return body, etag


@router.get("")
async def get_syllabus(request: Request, _user: CurrentUser = Depends(get_current_user)):
    """The syllabus is static data, so browsers may keep it for an hour and revalidate by ETag."""
    body, etag = _payload()
    headers = {"ETag": etag, "Cache-Control": "private, max-age=3600"}
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers=headers)
    return JSONResponse(body, headers=headers)
