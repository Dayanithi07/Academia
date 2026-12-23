"""Change counters the client polls to know which of its cached responses are stale."""

from fastapi import APIRouter, Depends, Response

from app.core import cache, cache_policy as cp
from app.dependencies.auth import CurrentUser, get_current_user

router = APIRouter(tags=["Sync"])

GROUPS = ("papers", "bank", "exams", "student", "admin", "public")


def _groups(user: CurrentUser) -> dict[str, list[cache.Tag]]:
    school = str(user.school_id)
    admin = [(cp.ADMIN, r) for r in (cp.SCHOOLS, cp.USERS, cp.GRANTS, cp.CONTENT, cp.TAKEDOWNS)]
    return {
        "papers": [(school, cp.PAPERS), (school, cp.DUPLICATES)],
        "bank": [(school, cp.BANK), (school, cp.GRANTS_TARGET)],
        "exams": [(school, cp.EXAMS)],
        "student": [(cp.user_scope(user.user_id), cp.STUDENT)],
        "admin": admin if user.role == "Admin" else [],
        "public": [(cp.PUBLIC, cp.REGISTRATION)],
    }


@router.get("/sync")
async def sync_versions(response: Response, current_user: CurrentUser = Depends(get_current_user)):
    response.headers["Cache-Control"] = "no-store"
    groups = _groups(current_user)
    tags = [t for members in groups.values() for t in members]
    counters = await cache.versions(tags) if tags else []
    if counters is None:  # cache off or Valkey down: zeros, the client falls back to its TTLs
        response.headers["X-Cache"] = "BYPASS"
        return {"versions": {g: 0 for g in GROUPS}}
    it = iter(counters)
    return {"versions": {g: sum(next(it) for _ in members) for g, members in groups.items()}}
