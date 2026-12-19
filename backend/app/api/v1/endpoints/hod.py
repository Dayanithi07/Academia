from uuid import UUID
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies.auth import get_tenant_db, require_roles
from app.repositories.paper_repo import PaperRepository
from app.schemas.paper import DuplicateResolveRequest, HodRejectRequest, PaperOut
from app.services.paper_service import PaperService

router = APIRouter(
    prefix="/hod",
    tags=["HOD Approval"],
    dependencies=[Depends(require_roles("HOD"))],
)


@router.get("/submissions", response_model=list[PaperOut])
async def list_submissions(db: AsyncSession = Depends(get_tenant_db)):
    return await PaperRepository(db).list_papers(status="Submitted")


@router.post("/papers/{paper_id}/approve", response_model=PaperOut)
async def approve_paper(paper_id: UUID, db: AsyncSession = Depends(get_tenant_db)):
    return await PaperService(db).approve_paper(paper_id)


@router.post("/papers/{paper_id}/reject", response_model=PaperOut)
async def reject_paper(
    paper_id: UUID,
    body: HodRejectRequest,
    db: AsyncSession = Depends(get_tenant_db),
):
    return await PaperService(db).reject_paper(paper_id, body.feedback)


@router.get("/duplicates")
async def list_duplicates(db: AsyncSession = Depends(get_tenant_db)):
    return await PaperRepository(db).list_duplicates()


@router.post("/duplicates/{flag_id}/resolve")
async def resolve_duplicate(
    flag_id: UUID,
    body: DuplicateResolveRequest,
    db: AsyncSession = Depends(get_tenant_db),
):
    return await PaperRepository(db).resolve_duplicate(flag_id, body.resolution)
