"""Endpoints for Shared Teacher Workspaces (same-school, subject, section collaboration)."""

from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies.auth import CurrentUser, get_current_user, get_tenant_db, require_roles
from app.schemas.workspace import (
    WorkspaceCommentCreate,
    WorkspaceCommentOut,
    WorkspaceCreate,
    WorkspaceDetailOut,
    WorkspaceItemCreate,
    WorkspaceItemOut,
    WorkspaceItemUpdate,
    WorkspaceStatusUpdate,
    WorkspaceSummaryOut,
)
from app.services.workspace_service import WorkspaceService

router = APIRouter(
    prefix="/teacher/workspaces",
    tags=["Teacher Workspaces"],
    dependencies=[Depends(require_roles("Teacher", "HOD"))],
)


@router.get("", response_model=list[WorkspaceSummaryOut])
async def list_workspaces(
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
    subject: Optional[str] = Query(default=None),
    section: Optional[str] = Query(default=None),
    class_level: Optional[int] = Query(default=None),
) -> list[WorkspaceSummaryOut]:
    return await WorkspaceService(db).list_workspaces(
        current_user, subject=subject, section=section, class_level=class_level
    )


@router.post("", response_model=WorkspaceDetailOut, status_code=201)
async def create_workspace(
    payload: WorkspaceCreate,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
) -> WorkspaceDetailOut:
    return await WorkspaceService(db).create_workspace(current_user, payload)


@router.get("/{workspace_id}", response_model=WorkspaceDetailOut)
async def get_workspace(
    workspace_id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
) -> WorkspaceDetailOut:
    return await WorkspaceService(db).get_workspace(workspace_id, current_user)


@router.post("/{workspace_id}/join", response_model=WorkspaceDetailOut)
async def join_workspace(
    workspace_id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
) -> WorkspaceDetailOut:
    return await WorkspaceService(db).join_workspace(workspace_id, current_user)


@router.post("/{workspace_id}/items", response_model=WorkspaceItemOut, status_code=201)
async def add_workspace_item(
    workspace_id: UUID,
    payload: WorkspaceItemCreate,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
) -> WorkspaceItemOut:
    return await WorkspaceService(db).add_item(workspace_id, current_user, payload)


@router.patch("/{workspace_id}/items/{item_id}", response_model=WorkspaceItemOut)
async def update_workspace_item(
    workspace_id: UUID,
    item_id: UUID,
    payload: WorkspaceItemUpdate,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
) -> WorkspaceItemOut:
    return await WorkspaceService(db).update_item(workspace_id, item_id, current_user, payload)


@router.delete("/{workspace_id}/items/{item_id}", status_code=204)
async def delete_workspace_item(
    workspace_id: UUID,
    item_id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
) -> None:
    await WorkspaceService(db).delete_item(workspace_id, item_id, current_user)


@router.post("/{workspace_id}/comments", response_model=WorkspaceCommentOut, status_code=201)
async def add_workspace_comment(
    workspace_id: UUID,
    payload: WorkspaceCommentCreate,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
) -> WorkspaceCommentOut:
    return await WorkspaceService(db).add_comment(workspace_id, current_user, payload)


@router.patch("/{workspace_id}/status", response_model=WorkspaceDetailOut)
async def update_workspace_status(
    workspace_id: UUID,
    payload: WorkspaceStatusUpdate,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
) -> WorkspaceDetailOut:
    return await WorkspaceService(db).update_status(workspace_id, current_user, payload.status)


@router.delete("/{workspace_id}", status_code=204)
async def delete_workspace(
    workspace_id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
) -> None:
    await WorkspaceService(db).delete_workspace(workspace_id, current_user)
