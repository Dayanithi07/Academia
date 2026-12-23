import csv
import io
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, update as sa_update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_db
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
async def list_schools(db: AsyncSession = Depends(get_db)):
    return await SchoolRepository(db).list_all()


@router.post("/schools", response_model=SchoolOut)
async def create_school(
    body: SchoolCreate,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_db),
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
    db: AsyncSession = Depends(get_db),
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
async def list_users(db: AsyncSession = Depends(get_db)):
    return await UserRepository(db).list_all()


@router.post("/users", response_model=UserOut)
async def create_user(
    body: UserCreate,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_db),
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
    db: AsyncSession = Depends(get_db),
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
    db: AsyncSession = Depends(get_db),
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
async def list_grants(db: AsyncSession = Depends(get_db)):
    return await GovernanceRepository(db).list_grants()


@router.post("/grants", response_model=ContentGrantOut)
async def create_grant(
    body: ContentGrantCreate,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_db),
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
    db: AsyncSession = Depends(get_db),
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
async def list_takedowns(db: AsyncSession = Depends(get_db)):
    return await GovernanceRepository(db).list_takedowns()


@router.post("/takedowns/{takedown_id}/resolve")
async def resolve_takedown(
    takedown_id: UUID,
    body: TakedownResolveRequest,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_db),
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
    return takedown


@router.get("/audit-logs")
async def list_audit_logs(
    school: str | None = None,
    actor_role: str | None = None,
    action: str | None = None,
    export_csv: bool = False,
    db: AsyncSession = Depends(get_db),
):
    logs = await GovernanceRepository(db).list_audit_logs(
        school=school, actor_role=actor_role, action=action
    )
    if not export_csv:
        return logs
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        ["id", "timestamp", "date", "actor", "actor_role", "school", "action", "target_resource", "ip_address", "http_status"]
    )
    for l in logs:
        writer.writerow(
            [str(l.id), l.timestamp, l.date, l.actor, l.actor_role, l.school, l.action, l.target_resource, l.ip_address, l.http_status]
        )
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=academia_audit_logs.csv"},
    )


@router.get("/content", response_model=list[SchoolContentItemOut])
async def list_all_content(db: AsyncSession = Depends(get_db)):
    return await GovernanceRepository(db).list_content_items()


@router.patch("/content/{item_id}", response_model=SchoolContentItemOut)
async def update_content_status(
    item_id: UUID,
    body: ContentStatusUpdateRequest,
    current_user: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_db),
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
async def get_telemetry(db: AsyncSession = Depends(get_db)):
    return await GovernanceRepository(db).get_telemetry()
