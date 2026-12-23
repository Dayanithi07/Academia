"""Student analytics service: syllabus recommendations via ai_engine recommender."""

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from ai_engine.recommendations.recommender import Recommender

from app.repositories.exam_repo import ExamRepository
from app.repositories.paper_repo import PaperRepository


class StudentAnalyticsService:
    def __init__(self, db: AsyncSession) -> None:
        self.exams = ExamRepository(db)
        self.papers = PaperRepository(db)
        self.recommender = Recommender()

    async def recommendations(
        self,
        student_id: UUID,
        school_id: UUID,
        subject: str | None = None,
        limit: int = 10,
        focus_chapters: list[str] | None = None,
    ) -> list[dict]:
        questions = await self.papers.list_approved_questions(subject=subject, school_id=school_id)
        question_ids = [str(q.id) for q in questions]
        if not question_ids:
            return []

        syllabus_db = {
            str(q.id): [tag for tag in (q.chapter, q.topic) if tag]
            for q in questions
        }
        target_chapters = focus_chapters or sorted({q.chapter for q in questions})
        cold_ranked, _ = self.recommender.cold_start_rank(
            question_ids, target_chapters
        )

        attempts = await self.exams.list_student_attempts(student_id, school_id=school_id)
        interaction_data = self._interaction_data(attempts)
        warm_ranked, results = self.recommender.warm_start_rank(
            question_ids, interaction_data, syllabus_db, cold_ranked
        )

        by_id = {str(q.id): q for q in questions}
        by_result = {r.question_id: r for r in results}
        payload: list[dict] = []
        for qid in warm_ranked[:limit]:
            question = by_id[qid]
            result = by_result[qid]
            payload.append(
                {
                    "question_id": qid,
                    "subject": question.subject,
                    "chapter": question.chapter,
                    "topic": question.topic,
                    "marks": question.marks,
                    "difficulty": question.difficulty,
                    "rank": result.rank,
                    "reason": result.reason,
                }
            )
        return payload

    @staticmethod
    def _interaction_data(attempts: list) -> dict[str, dict]:
        return {}
