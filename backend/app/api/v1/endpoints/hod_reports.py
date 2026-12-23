import csv
import io
from uuid import UUID
from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache_policy as cp
from app.dependencies.auth import CurrentUser, get_tenant_db, require_roles
from app.repositories.paper_repo import PaperRepository

router = APIRouter(
    prefix="/hod/reports",
    tags=["HOD Reports"],
    dependencies=[Depends(require_roles("HOD"))],
)


@router.get("")
async def get_academic_reports(
    request: Request,
    export_csv: bool = False,
    current_user: CurrentUser = Depends(require_roles("HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    async def load():
        approved = await PaperRepository(db).list_approved_questions(
            school_id=UUID(current_user.school_id)
        )
        by_subject: dict[str, int] = {}
        for q in approved:
            by_subject[q.subject] = by_subject.get(q.subject, 0) + 1
        return {
            "subject_summary": [
                {"subject": sub, "approved_questions": count}
                for sub, count in sorted(by_subject.items())
            ],
            "total_approved": len(approved),
        }

    if not export_csv:
        return await cp.serve(
            request, current_user.school_id, cp.BANK, load, params={"v": "reports"}
        )
    rows = (await load())["subject_summary"]

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["subject", "approved_questions"])
    for r in rows:
        writer.writerow([r["subject"], r["approved_questions"]])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=hod_academic_report.csv"},
    )
