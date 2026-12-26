from fastapi import APIRouter

from app.api.v1.endpoints import (
    admin,
    auth,
    exports,
    hod,
    hod_reports,
    notifications,
    question_bank,
    registration,
    syllabus,
    student_analytics,
    student_exams,
    sync,
    teacher_exams,
    teacher_papers,
    teacher_workspaces,
)

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(registration.router)
api_router.include_router(admin.router)
api_router.include_router(teacher_papers.router)
api_router.include_router(hod.router)
api_router.include_router(hod_reports.router)
api_router.include_router(exports.router)
api_router.include_router(question_bank.router)
api_router.include_router(teacher_exams.router)
api_router.include_router(teacher_workspaces.router)
api_router.include_router(student_exams.router)
api_router.include_router(student_analytics.router)
api_router.include_router(notifications.router)
api_router.include_router(sync.router)
api_router.include_router(syllabus.router)
api_router.include_router(syllabus.hod_router)


@api_router.get("/ping", tags=["Health"])
async def ping() -> dict[str, str]:
    return {"message": "Academia API v1 ready"}
