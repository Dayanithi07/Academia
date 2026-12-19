import csv
import io
from fastapi import APIRouter, Depends, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies.auth import get_tenant_db, require_roles
from app.repositories.paper_repo import PaperRepository

router = APIRouter(
    prefix="/hod/reports",
    tags=["HOD Reports"],
    dependencies=[Depends(require_roles("HOD"))],
)


@router.get("")
async def get_academic_reports(
    export_csv: bool = False,
    db: AsyncSession = Depends(get_tenant_db),
):
    approved = await PaperRepository(db).list_approved_questions()
    by_subject: dict[str, int] = {}
    for q in approved:
        by_subject[q.subject] = by_subject.get(q.subject, 0) + 1

    rows = [
        {"subject": sub, "approved_questions": count}
        for sub, count in sorted(by_subject.items())
    ]
    if not export_csv:
        return {"subject_summary": rows, "total_approved": len(approved)}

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
