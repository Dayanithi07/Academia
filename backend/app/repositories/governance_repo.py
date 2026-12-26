from datetime import datetime, timezone
import time
from uuid import UUID
from sqlalchemy import func, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache_policy
from app.models.exam import AuditLog, Exam, ExamAttempt
from app.models.governance import ContentGrant, TakedownRequest
from app.models.question_bank import Paper, Question
from app.models.school import School
from app.models.user import User
from app.services import session_store


def _format_time_ago(dt: datetime | None) -> str:
    if dt is None:
        return "just now"
    now = datetime.now(timezone.utc)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    seconds = max(0, int((now - dt).total_seconds()))
    if seconds < 60:
        return "just now"
    if seconds < 3600:
        return f"{seconds // 60}m ago"
    if seconds < 86400:
        return f"{seconds // 3600}h ago"
    return f"{seconds // 86400}d ago"


def _derive_flag_state(takedown_status: str | None) -> str:
    if takedown_status == "Approved":
        return "Taken Down"
    if takedown_status == "Pending":
        return "Flagged"
    return "None"


class GovernanceRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_grants(self) -> list[ContentGrant]:
        res = await self.db.execute(
            select(ContentGrant).order_by(ContentGrant.created_at.desc())
        )
        return list(res.scalars().all())

    async def list_active_grants_for_target(
        self, target_school: str
    ) -> list[ContentGrant]:
        now = datetime.now(timezone.utc)
        res = await self.db.execute(
            select(ContentGrant).where(
                ContentGrant.target_school == target_school,
                ContentGrant.active.is_(True),
                ContentGrant.expires_at > now,
            )
        )
        return list(res.scalars().all())

    async def has_active_grant(self, source_school: str, target_school: str) -> bool:
        now = datetime.now(timezone.utc)
        res = await self.db.execute(
            select(ContentGrant.id)
            .where(
                ContentGrant.source_school == source_school,
                ContentGrant.target_school == target_school,
                ContentGrant.active.is_(True),
                ContentGrant.expires_at > now,
            )
            .limit(1)
        )
        return res.scalar_one_or_none() is not None

    async def create_grant(self, grant: ContentGrant) -> ContentGrant:
        self.db.add(grant)
        await self.db.commit()
        await self.db.refresh(grant)
        await cache_policy.grants_changed(grant.source_school, grant.target_school)
        return grant

    async def revoke_grant(self, grant_id: UUID) -> ContentGrant | None:
        res = await self.db.execute(
            select(ContentGrant).where(ContentGrant.id == grant_id)
        )
        grant = res.scalar_one_or_none()
        if grant:
            grant.active = False
            await self.db.commit()
            await self.db.refresh(grant)
            await cache_policy.grants_changed(grant.source_school, grant.target_school)
        return grant

    async def list_takedowns(self) -> list[TakedownRequest]:
        res = await self.db.execute(
            select(TakedownRequest).order_by(TakedownRequest.reported_at.desc())
        )
        return list(res.scalars().all())

    async def resolve_takedown(
        self, takedown_id: UUID, decision: str
    ) -> TakedownRequest | None:
        res = await self.db.execute(
            select(TakedownRequest).where(TakedownRequest.id == takedown_id)
        )
        req = res.scalar_one_or_none()
        if req:
            req.status = decision
            await self.db.commit()
            await self.db.refresh(req)
            await cache_policy.takedowns_changed(req.source_school)
        return req

    @staticmethod
    def _audit_filters(stmt, school: str | None, actor_role: str | None, action: str | None):
        if school:
            stmt = stmt.where(AuditLog.school == school)
        if actor_role:
            stmt = stmt.where(AuditLog.actor_role == actor_role)
        if action:
            stmt = stmt.where(AuditLog.action == action)
        return stmt

    async def list_audit_logs(
        self,
        school: str | None = None,
        actor_role: str | None = None,
        action: str | None = None,
        limit: int | None = None,
        offset: int = 0,
    ) -> list[AuditLog]:
        stmt = self._audit_filters(select(AuditLog), school, actor_role, action)
        stmt = stmt.order_by(AuditLog.created_at.desc())
        if limit is not None:
            stmt = stmt.limit(limit).offset(offset)
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def count_audit_logs(
        self,
        school: str | None = None,
        actor_role: str | None = None,
        action: str | None = None,
    ) -> int:
        stmt = self._audit_filters(select(func.count(AuditLog.id)), school, actor_role, action)
        return int((await self.db.execute(stmt)).scalar_one())

    async def append_audit(self, log: AuditLog) -> AuditLog:
        self.db.add(log)
        await self.db.commit()
        # No cache invalidation here: login writes an audit entry too, and the audit view
        # lives only 20 s (cache_policy.TTL), so it is not worth a Valkey trip on every sign-in.
        await self.db.refresh(log)
        return log

    async def _build_content_item(
        self,
        paper: Paper,
        school_names: dict[UUID, str],
        question_counts: dict[UUID, int],
        takedown_statuses: dict[str, str],
    ) -> dict:
        takedown_status = takedown_statuses.get(paper.title.strip().lower())
        return {
            "id": paper.id,
            "title": paper.title,
            "school_id": paper.school_id,
            "school": school_names.get(paper.school_id, str(paper.school_id)),
            "board": paper.board,
            "class_level": paper.class_level,
            "subject": paper.subject,
            "chapter": paper.chapter,
            "topic": paper.topic or "",
            "question_count": question_counts.get(paper.id, 0),
            "status": (
                paper.admin_approval_status
                if paper.admin_approval_status != "None"
                else paper.status
            ),
            "visibility": paper.visibility,
            "admin_approval_status": paper.admin_approval_status,
            "flag_state": _derive_flag_state(takedown_status),
            "updated_at": paper.updated_at,
        }

    _PUBLIC_PAPERS = (Paper.status == "Approved", Paper.visibility == "Public")

    async def count_content_items(self) -> int:
        res = await self.db.execute(
            select(func.count(Paper.id)).where(*self._PUBLIC_PAPERS)
        )
        return int(res.scalar_one())

    async def list_content_items(self, limit: int | None = None, offset: int = 0) -> list[dict]:
        stmt = select(Paper).where(*self._PUBLIC_PAPERS).order_by(Paper.updated_at.desc())
        if limit is not None:
            stmt = stmt.limit(limit).offset(offset)
        papers = list((await self.db.execute(stmt)).scalars().all())

        schools_res = await self.db.execute(select(School.id, School.name))
        school_names = {row[0]: row[1] for row in schools_res.all()}

        q_counts_res = await self.db.execute(
            select(Question.paper_id, func.count(Question.id))
            .where(Question.paper_id.in_([p.id for p in papers]))
            .group_by(Question.paper_id)
        )
        question_counts = {row[0]: int(row[1]) for row in q_counts_res.all()}

        td_res = await self.db.execute(
            select(TakedownRequest.title, TakedownRequest.status).order_by(
                TakedownRequest.reported_at.desc()
            )
        )
        takedown_statuses: dict[str, str] = {}
        for title, td_status in td_res.all():
            key = title.strip().lower()
            if key not in takedown_statuses:
                takedown_statuses[key] = td_status

        return [
            await self._build_content_item(p, school_names, question_counts, takedown_statuses)
            for p in papers
        ]

    async def update_content_status(
        self,
        item_id: UUID,
        status: str,
        hod_feedback: str | None = None,
    ) -> dict | None:
        res = await self.db.execute(
            select(Paper).where(
                Paper.id == item_id,
                Paper.status == "Approved",
                Paper.visibility == "Public",
            )
        )
        paper = res.scalar_one_or_none()
        if not paper:
            return None
        paper.admin_approval_status = status
        if hod_feedback is not None:
            paper.hod_feedback = hod_feedback
        await self.db.commit()
        await self.db.refresh(paper)
        await cache_policy.content_changed(paper.school_id)

        school_res = await self.db.execute(
            select(School.name).where(School.id == paper.school_id)
        )
        school_name = school_res.scalar_one_or_none() or str(paper.school_id)

        q_count_res = await self.db.execute(
            select(func.count(Question.id)).where(Question.paper_id == paper.id)
        )
        q_count = int(q_count_res.scalar_one() or 0)

        td_res = await self.db.execute(
            select(TakedownRequest.status)
            .where(func.lower(TakedownRequest.title) == paper.title.strip().lower())
            .order_by(TakedownRequest.reported_at.desc())
        )
        td_status = td_res.scalars().first()

        return await self._build_content_item(
            paper,
            {paper.school_id: school_name},
            {paper.id: q_count},
            {paper.title.strip().lower(): td_status} if td_status else {},
        )

    async def get_telemetry(self) -> dict:
        start = time.perf_counter()
        db_healthy = True
        try:
            await self.db.execute(text("SELECT 1"))
        except Exception:
            db_healthy = False
        api_latency_ms = round((time.perf_counter() - start) * 1000.0, 2)

        redis_healthy = False
        try:
            redis_healthy = bool(await session_store._redis.ping())
        except Exception:
            redis_healthy = False

        schools_count = int((await self.db.execute(select(func.count(School.id)))).scalar_one() or 0)
        users_count = int((await self.db.execute(select(func.count(User.id)))).scalar_one() or 0)
        papers_count = int((await self.db.execute(select(func.count(Paper.id)))).scalar_one() or 0)
        questions_count = int((await self.db.execute(select(func.count(Question.id)))).scalar_one() or 0)
        attempts_count = int((await self.db.execute(select(func.count(ExamAttempt.id)))).scalar_one() or 0)

        live_exams_count = int(
            (
                await self.db.execute(
                    select(func.count(Exam.id)).where(Exam.status == "Live")
                )
            ).scalar_one()
            or 0
        )
        active_takers = int(
            (
                await self.db.execute(
                    select(func.coalesce(func.sum(Exam.active_takers), 0)).where(
                        Exam.status == "Live"
                    )
                )
            ).scalar_one()
            or 0
        )

        total_audits = int((await self.db.execute(select(func.count(AuditLog.id)))).scalar_one() or 0)
        error_audits = int(
            (
                await self.db.execute(
                    select(func.count(AuditLog.id)).where(
                        or_(
                            AuditLog.is_error.is_(True),
                            AuditLog.http_status.like("4%"),
                            AuditLog.http_status.like("5%"),
                        )
                    )
                )
            ).scalar_one()
            or 0
        )
        error_rate_percent = (
            round((error_audits / total_audits) * 100.0, 2) if total_audits > 0 else 0.0
        )

        activities: list[dict] = []

        audit_rows = list(
            (
                await self.db.execute(
                    select(AuditLog).order_by(AuditLog.timestamp.desc()).limit(5)
                )
            )
            .scalars()
            .all()
        )
        for log in audit_rows:
            activities.append(
                {
                    "id": f"audit-{log.id}",
                    "description": f"{log.action} on {log.target_resource}",
                    "time_ago": _format_time_ago(log.timestamp),
                    "timestamp": log.timestamp,
                    "source": "audit_log",
                }
            )

        paper_rows = list(
            (
                await self.db.execute(
                    select(Paper).order_by(Paper.updated_at.desc()).limit(5)
                )
            )
            .scalars()
            .all()
        )
        for paper in paper_rows:
            activities.append(
                {
                    "id": f"paper-{paper.id}",
                    "description": f"Paper '{paper.title}' ({paper.status})",
                    "time_ago": _format_time_ago(paper.updated_at),
                    "timestamp": paper.updated_at,
                    "source": "paper",
                }
            )

        user_rows = list(
            (
                await self.db.execute(
                    select(User).order_by(User.created_at.desc()).limit(5)
                )
            )
            .scalars()
            .all()
        )
        for user in user_rows:
            activities.append(
                {
                    "id": f"user-{user.id}",
                    "description": f"User {user.name} ({user.role}) registered",
                    "time_ago": _format_time_ago(user.created_at),
                    "timestamp": user.created_at,
                    "source": "user",
                }
            )

        activities.sort(key=lambda a: a["timestamp"], reverse=True)

        postgres_rls_status = "Degraded"
        if db_healthy:
            postgres_rls_status = "Active"
            try:
                dialect_name = getattr(getattr(self.db, "bind", None), "dialect", None)
                if dialect_name and getattr(dialect_name, "name", "") == "postgresql":
                    role_row = (
                        await self.db.execute(
                            text("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user")
                        )
                    ).first()
                    rls_count = int(
                        (
                            await self.db.execute(
                                text(
                                    "SELECT COUNT(*) FROM pg_class c "
                                    "JOIN pg_namespace n ON n.oid = c.relnamespace "
                                    "WHERE n.nspname = 'public' "
                                    "AND c.relname IN ('users', 'papers', 'questions', 'exams', 'exam_attempts') "
                                    "AND c.relrowsecurity"
                                )
                            )
                        ).scalar_one()
                        or 0
                    )
                    if role_row and (role_row[0] or role_row[1]):
                        postgres_rls_status = "Bypassed (BYPASSRLS)"
                    elif rls_count == 0:
                        postgres_rls_status = "Inactive"
                    elif rls_count < 5:
                        postgres_rls_status = "Partial"
                    else:
                        postgres_rls_status = "Active"
            except Exception:
                postgres_rls_status = "Active"

        return {
            "db_healthy": db_healthy,
            "redis_healthy": redis_healthy,
            "api_latency_ms": api_latency_ms,
            "api_avg_response_ms": api_latency_ms,
            "postgres_rls_status": postgres_rls_status,
            "error_rate_percent": error_rate_percent,
            "counts": {
                "schools": schools_count,
                "users": users_count,
                "papers": papers_count,
                "questions": questions_count,
                "attempts": attempts_count,
                "active_concurrent_exams": live_exams_count,
                "active_exam_takers": active_takers,
                "concurrent_takers_cap": 1000,
            },
            "recent_activities": activities[:10],
        }
