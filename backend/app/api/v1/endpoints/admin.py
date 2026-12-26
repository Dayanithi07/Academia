import csv
import io
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import func, update as sa_update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.pagination import Page, page_params, serve_paged
from app.core import cache, cache_policy as cp
from app.db.database import get_admin_db
from app.dependencies.auth import CurrentUser, require_roles
from app.models.registration import RegistrationRequest
from app.repositories.governance_repo import GovernanceRepository
from app.repositories.school_repo import SchoolRepository
from app.repositories.user_repo import UserRepository
from app.schemas.admin import (
    BulkImportRequest,
    ContentGrantCreate,
    ContentGrantOut,
    ContentStatusUpdateRequest,
    SchoolContentItemOut,
    SchoolCreate,
    SchoolOut,
    SchoolUpdate,
    TakedownResolveRequest,
    TelemetryOut,
    UserCreate,
    UserOut,
    UserUpdate,
)
from app.services.admin_service import AdminService
from app.services.audit_service import AuditService

router = APIRouter(
    prefix="/admin",
    tags=["Admin Governance"],
    dependencies=[Depends(require_roles("Admin"))],
)


@router.get("/schools", response_model=list[SchoolOut])
async def list_schools(request: Request, db: AsyncSession = Depends(get_admin_db)):
    async def load():
        return await SchoolRepository(db).list_all()

    return await cp.serve(request, cp.ADMIN, cp.SCHOOLS, load, response_type=list[SchoolOut])


@router.post("/schools", response_model=SchoolOut)
async def create_school(
    body: SchoolCreate,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_admin_db),
):
    school = await AdminService(db).create_school(body)
    await AuditService(db).record(
        actor=current_user.user_id,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="school.create",
        target_resource=school.name,
    )
    return school


@router.patch("/schools/{school_id}", response_model=SchoolOut)
async def update_school(
    school_id: UUID,
    body: SchoolUpdate,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_admin_db),
):
    school = await AdminService(db).update_school(school_id, body)
    await AuditService(db).record(
        actor=current_user.user_id,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="school.update",
        target_resource=school.name,
    )
    return school


@router.get("/users", response_model=list[UserOut])
async def list_users(
    request: Request,
    page: Page = Depends(page_params),
    db: AsyncSession = Depends(get_admin_db),
):
    repo = UserRepository(db)

    async def load():
        return await repo.list_all(limit=page.limit, offset=page.offset)

    return await serve_paged(
        request, cp.ADMIN, cp.USERS, load, repo.count, page, response_type=list[UserOut]
    )


@router.post("/users", response_model=UserOut)
async def create_user(
    body: UserCreate,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_admin_db),
):
    user = await AdminService(db).create_user(body)
    await AuditService(db).record(
        actor=current_user.user_id,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="user.create",
        target_resource=user.email,
    )
    return user


@router.patch("/users/{user_id}", response_model=UserOut)
async def update_user(
    user_id: UUID,
    body: UserUpdate,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_admin_db),
):
    existing = await UserRepository(db).get_by_id(user_id)
    old_email = existing.email if existing else None
    user = await AdminService(db).update_user(user_id, body)
    reg_vals = {
        k: v
        for k, v in {
            "name": user.name if body.name is not None else None,
            "email": user.email if body.email is not None else None,
            "role": user.role if body.role is not None else None,
            "school_id": user.school_id if body.school_id is not None else None,
        }.items()
        if v is not None
    }
    if reg_vals and old_email:
        await db.execute(
            sa_update(RegistrationRequest)
            .where(func.lower(RegistrationRequest.email) == old_email.lower())
            .values(**reg_vals)
        )
        await db.commit()
        await db.refresh(user)
    await AuditService(db).record(
        actor=current_user.user_id,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="user.update",
        target_resource=user.email,
    )
    return user


@router.post("/users/bulk-import")
async def bulk_import_users(
    body: BulkImportRequest,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_admin_db),
) -> dict[str, int]:
    count = await AdminService(db).bulk_import_users(body.csv_text)
    await AuditService(db).record(
        actor=current_user.user_id,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="user.bulk_import",
        target_resource=f"{count} users",
    )
    return {"imported_count": count}


@router.get("/grants", response_model=list[ContentGrantOut])
async def list_grants(request: Request, db: AsyncSession = Depends(get_admin_db)):
    async def load():
        return await GovernanceRepository(db).list_grants()

    return await cp.serve(request, cp.ADMIN, cp.GRANTS, load, response_type=list[ContentGrantOut])


@router.post("/grants", response_model=ContentGrantOut)
async def create_grant(
    body: ContentGrantCreate,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_admin_db),
):
    grant = await AdminService(db).create_grant(body, granted_by=current_user.user_id)
    await AuditService(db).record(
        actor=current_user.user_id,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="grant.create",
        target_resource=grant.resource_title,
    )
    return grant


@router.delete("/grants/{grant_id}")
async def revoke_grant(
    grant_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_admin_db),
):
    grant = await GovernanceRepository(db).revoke_grant(grant_id)
    if not grant:
        raise HTTPException(status_code=404, detail="Content grant not found")
    await AuditService(db).record(
        actor=current_user.user_id,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="grant.revoke",
        target_resource=grant.resource_title,
    )
    return {"status": "revoked"}


@router.get("/takedowns")
async def list_takedowns(request: Request, db: AsyncSession = Depends(get_admin_db)):
    async def load():
        return await GovernanceRepository(db).list_takedowns()

    return await cp.serve(request, cp.ADMIN, cp.TAKEDOWNS, load)


@router.post("/takedowns/{takedown_id}/resolve")
async def resolve_takedown(
    takedown_id: UUID,
    body: TakedownResolveRequest,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_admin_db),
):
    takedown = await GovernanceRepository(db).resolve_takedown(
        takedown_id, body.decision
    )
    if not takedown:
        raise HTTPException(status_code=404, detail="Takedown request not found")
    await AuditService(db).record(
        actor=current_user.user_id,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="takedown.resolve",
        target_resource=takedown.title,
    )
    # The request records only the school name, so tell that school's HODs.
    try:
        school = await SchoolRepository(db).get_by_name(takedown.source_school)
        if school:
            from app.repositories.notification_repo import NotificationRepository

            await NotificationRepository(db).emit_safe(
                school_id=school.id,
                target_role="HOD",
                title="Takedown Request Decided",
                detail=f"Takedown of '{takedown.title}' was marked {takedown.status}.",
                path="/hod/submissions",
            )
    except Exception as exc:  # noqa: BLE001
        import logging

        logging.getLogger(__name__).warning("takedown notify failed: %s", type(exc).__name__)
    return takedown


def _sanitize_csv_cell(value: object) -> str:
    """Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)."""
    text = "" if value is None else str(value)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


@router.get("/audit-logs")
async def list_audit_logs(
    request: Request,
    school: str | None = None,
    actor_role: str | None = None,
    action: str | None = None,
    export_csv: bool = False,
    page: Page = Depends(page_params),
    db: AsyncSession = Depends(get_admin_db),
):
    repo = GovernanceRepository(db)
    filters = {"school": school, "actor_role": actor_role, "action": action}

    if not export_csv:
        async def load():
            return await repo.list_audit_logs(**filters, limit=page.limit, offset=page.offset)

        async def count():
            return await repo.count_audit_logs(**filters)

        return await serve_paged(
            request, cp.ADMIN, cp.AUDIT, load, count, page,
            params={"school": school, "role": actor_role, "action": action},
        )
    logs = await repo.list_audit_logs(**filters)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        ["id", "timestamp", "date", "actor", "actor_role", "school", "action", "target_resource", "ip_address", "http_status"]
    )
    for l in logs:
        writer.writerow(
            [
                _sanitize_csv_cell(v)
                for v in (
                    l.id,
                    l.timestamp,
                    l.date,
                    l.actor,
                    l.actor_role,
                    l.school,
                    l.action,
                    l.target_resource,
                    l.ip_address,
                    l.http_status,
                )
            ]
        )
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=academia_audit_logs.csv"},
    )


@router.get("/content", response_model=list[SchoolContentItemOut])
async def list_all_content(
    request: Request,
    page: Page = Depends(page_params),
    db: AsyncSession = Depends(get_admin_db),
):
    repo = GovernanceRepository(db)

    async def load():
        return await repo.list_content_items(limit=page.limit, offset=page.offset)

    return await serve_paged(
        request, cp.ADMIN, cp.CONTENT, load, repo.count_content_items, page, response_type=list[SchoolContentItemOut]
    )


@router.patch("/content/{item_id}", response_model=SchoolContentItemOut)
async def update_content_status(
    item_id: UUID,
    body: ContentStatusUpdateRequest,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_admin_db),
):
    item = await GovernanceRepository(db).update_content_status(
        item_id=item_id,
        status=body.status,
        hod_feedback=body.hod_feedback,
    )
    if not item:
        raise HTTPException(status_code=404, detail="Content item not found")
    await AuditService(db).record(
        actor=current_user.user_id,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="content.status_update",
        target_resource=f"{item['title']} ({body.status})",
    )
    return item


@router.get("/telemetry", response_model=TelemetryOut)
async def get_telemetry(request: Request, db: AsyncSession = Depends(get_admin_db)):
    async def load():
        return {**await GovernanceRepository(db).get_telemetry(), "cache": dict(cache.stats)}

    return await cp.serve(request, cp.ADMIN, cp.TELEMETRY, load, response_type=TelemetryOut)
