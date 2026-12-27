"""Student analytics service: warm-start recommendations, performance, and practice tracking."""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from uuid import UUID

import redis.asyncio as aioredis
from redis.exceptions import RedisError
from sqlalchemy.ext.asyncio import AsyncSession

from ai_engine.llm.gemini_client import gemini_available, generate_text
from ai_engine.recommendations.recommender import Recommender

from app.core.config import settings
from app.repositories.exam_repo import ExamRepository
from app.repositories.paper_repo import PaperRepository
from app.repositories.user_repo import UserRepository

log = logging.getLogger(__name__)

_PRACTICE_TTL_SECONDS = 30 * 24 * 60 * 60
_REDIS_COOLDOWN_SECONDS = 30.0
_redis = aioredis.from_url(
    settings.REDIS_URL,
    decode_responses=True,
    socket_connect_timeout=1.5,
    socket_timeout=1.0,
    health_check_interval=30,
)
_redis_down_until = 0.0
_practice_mem: dict[str, dict[str, dict[str, float | int]]] = {}

_OPTION_LETTERS = {"A": 0, "B": 1, "C": 2, "D": 3}


def _practice_key(student_id: str | UUID) -> str:
    return f"practice:interactions:{student_id}"


def _normalize_option(raw: int | str) -> int | None:
    if isinstance(raw, bool):
        return None
    if isinstance(raw, int):
        return raw if 0 <= raw <= 3 else None
    text = str(raw).strip().upper()
    if text in _OPTION_LETTERS:
        return _OPTION_LETTERS[text]
    if text.isdigit():
        val = int(text)
        return val if 0 <= val <= 3 else None
    return None


def _extract_marks_map(question_scores: object) -> dict[str, float]:
    if not isinstance(question_scores, dict):
        return {}
    raw = question_scores.get("marks") if isinstance(question_scores.get("marks"), dict) else question_scores
    marks: dict[str, float] = {}
    for qid, val in raw.items():
        if isinstance(val, (int, float)) and not isinstance(val, bool):
            marks[str(qid)] = float(val)
    return marks


def _merge_stats(
    target: dict[str, dict[str, float | int]],
    source: dict[str, dict[str, float | int]],
) -> dict[str, dict[str, float | int]]:
    for qid, stats in source.items():
        entry = target.setdefault(qid, {"attempts": 0, "correct": 0, "time_sec": 0.0})
        entry["attempts"] = int(entry["attempts"]) + int(stats.get("attempts", 0))
        entry["correct"] = int(entry["correct"]) + int(stats.get("correct", 0))
        entry["time_sec"] = float(entry["time_sec"]) + float(stats.get("time_sec", 0.0))
    return target


class StudentAnalyticsService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.exams = ExamRepository(db)
        self.papers = PaperRepository(db)
        self.recommender = Recommender()

    async def get_practice_interactions(self, student_id: str | UUID) -> dict[str, dict[str, float | int]]:
        """Load recorded practice interactions for a student from Valkey or in-memory fallback."""
        global _redis_down_until
        key = _practice_key(student_id)
        if time.monotonic() >= _redis_down_until:
            try:
                raw = await _redis.get(key)
                if raw:
                    parsed = json.loads(raw)
                    if isinstance(parsed, dict):
                        return parsed
                return dict(_practice_mem.get(str(student_id), {}))
            except RedisError:
                _redis_down_until = time.monotonic() + _REDIS_COOLDOWN_SECONDS
                log.warning("Practice store Redis unavailable; using in-memory fallback", exc_info=True)
        return dict(_practice_mem.get(str(student_id), {}))

    async def record_practice_interaction(
        self,
        student_id: str | UUID,
        question_id: str | UUID,
        is_correct: bool,
        time_sec: float = 0.0,
    ) -> dict[str, float | int]:
        """Persist a single practice MCQ interaction for warm-start recommendations."""
        global _redis_down_until
        sid = str(student_id)
        qid = str(question_id)
        current = await self.get_practice_interactions(sid)
        prev = current.get(qid, {"attempts": 0, "correct": 0, "time_sec": 0.0})
        updated = {
            "attempts": int(prev.get("attempts", 0)) + 1,
            "correct": int(prev.get("correct", 0)) + (1 if is_correct else 0),
            "time_sec": round(float(prev.get("time_sec", 0.0)) + max(0.0, float(time_sec)), 2),
        }
        current[qid] = updated
        _practice_mem[sid] = current

        if time.monotonic() >= _redis_down_until:
            try:
                await _redis.set(_practice_key(sid), json.dumps(current), ex=_PRACTICE_TTL_SECONDS)
            except RedisError:
                _redis_down_until = time.monotonic() + _REDIS_COOLDOWN_SECONDS
                log.warning("Practice store Redis unavailable on write; kept in-memory fallback", exc_info=True)
        return updated

    async def recommendations(
        self,
        student_id: UUID,
        school_id: UUID,
        subject: str | None = None,
        limit: int = 10,
        focus_chapters: list[str] | None = None,
    ) -> list[dict]:
        student_class: int | None = None
        if self.db is not None and hasattr(self.db, "execute"):
            student = await UserRepository(self.db).get_by_id(student_id)
            if student is not None:
                student_class = getattr(student, "class_level", None)

        questions = await self.papers.list_approved_questions(
            subject=subject,
            class_level=student_class,
            school_id=school_id,
        )
        question_ids = [str(q.id) for q in questions]
        if not question_ids:
            return []

        syllabus_db = {
            str(q.id): [tag for tag in (q.chapter, q.topic) if tag]
            for q in questions
        }
        target_chapters = focus_chapters or sorted({q.chapter for q in questions})
        self.recommender.syllabus_db = syllabus_db
        cold_ranked, cold_results = self.recommender.cold_start_rank(
            question_ids, target_chapters
        )

        by_id = {str(q.id): q for q in questions}
        attempts = await self.exams.list_student_attempts(student_id, school_id=school_id)
        interaction_data = self._interaction_data(attempts, questions_by_id=by_id)
        practice_data = await self.get_practice_interactions(student_id)
        _merge_stats(interaction_data, practice_data)

        if not interaction_data:
            warm_ranked, results = cold_ranked, cold_results
        else:
            warm_ranked, results = self.recommender.warm_start_rank(
                question_ids, interaction_data, syllabus_db, cold_ranked
            )
        by_result = {r.question_id: r for r in results}

        # Apply eligibility/mastery/importance ordering:
        # 1) Prioritize unattempted or previously missed questions over already-mastered ones
        # 2) Boost important / High-priority / PYQ questions slightly within the same tier
        def _priority_key(qid: str) -> tuple[int, float, int]:
            st = interaction_data.get(qid, {})
            att = int(st.get("attempts", 0))
            corr = int(st.get("correct", 0))
            mastered = 1 if (att > 0 and corr >= att) else 0
            q = by_id[qid]
            imp = str(getattr(q, "importance", "") or "")
            imp_boost = 0.15 if imp == "High" else (0.08 if getattr(q, "is_important", False) else 0.0)
            pyq_boost = 0.05 if getattr(q, "pyq_year", None) else 0.0
            base_pos = warm_ranked.index(qid)
            return (mastered, -(imp_boost + pyq_boost), base_pos)

        ordered_ids = sorted(warm_ranked, key=_priority_key)[:limit]

        payload: list[dict] = [
            {
                "question_id": qid,
                "subject": by_id[qid].subject,
                "chapter": by_id[qid].chapter,
                "topic": by_id[qid].topic,
                "marks": by_id[qid].marks,
                "difficulty": by_id[qid].difficulty,
                "rank": idx + 1,
                "reason": by_result[qid].reason,
            }
            for idx, qid in enumerate(ordered_ids)
        ]
        return await self._apply_gemini_coaching(payload, interaction_data, by_id)

    @staticmethod
    async def _apply_gemini_coaching(
        payload: list[dict],
        interaction_data: dict[str, dict],
        by_id: dict[str, object],
    ) -> list[dict]:
        """Optionally refine order & explanations via Gemini; always fall back cleanly."""
        if not payload or not gemini_available():
            return payload

        chap_stats: dict[str, list[float]] = {}
        for qid, st in interaction_data.items():
            q = by_id.get(qid)
            if not q or not st.get("attempts"):
                continue
            acc = float(st.get("correct", 0)) / max(1, int(st["attempts"]))
            chap_stats.setdefault(getattr(q, "chapter", "General"), []).append(acc)

        weak_summary = [
            {"chapter": ch, "accuracy_pct": round((sum(vals) / len(vals)) * 100, 1), "items": len(vals)}
            for ch, vals in sorted(chap_stats.items())
        ][:8]
        candidates = [
            {
                "question_id": item["question_id"],
                "subject": item["subject"],
                "chapter": item["chapter"],
                "topic": item["topic"],
                "marks": item["marks"],
                "difficulty": item["difficulty"],
            }
            for item in payload
        ]
        prompt = (
            "You are an academic study coach for CBSE Classes 10/12. "
            "Given the student's chapter accuracy summary and candidate questions, "
            "return ONLY a JSON array of objects with keys `question_id` and `reason` (max 18 words each), "
            "ordering the most helpful questions first using ONLY the provided question_ids.\n"
            f"Weak summary: {json.dumps(weak_summary)}\n"
            f"Candidates: {json.dumps(candidates)}"
        )
        try:
            raw = await asyncio.wait_for(asyncio.to_thread(generate_text, prompt), timeout=3.0)
        except Exception:
            return payload
        if not raw:
            return payload

        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw.strip(), flags=re.IGNORECASE)
        try:
            parsed = json.loads(cleaned)
        except ValueError:
            return payload
        if not isinstance(parsed, list):
            return payload

        by_qid = {item["question_id"]: dict(item) for item in payload}
        reranked: list[dict] = []
        seen: set[str] = set()
        for entry in parsed:
            if not isinstance(entry, dict):
                continue
            qid = str(entry.get("question_id") or "")
            reason = str(entry.get("reason") or "").strip()
            if qid in by_qid and qid not in seen:
                seen.add(qid)
                row = by_qid[qid]
                if reason:
                    row["reason"] = reason[:180]
                reranked.append(row)
        for item in payload:
            if item["question_id"] not in seen:
                reranked.append(dict(item))
        for idx, item in enumerate(reranked, start=1):
            item["rank"] = idx
        return reranked

    async def performance(self, student_id: UUID, school_id: UUID) -> dict:
        """Compute overall, subject-level, and chapter-level accuracy for a student."""
        attempts = await self.exams.list_student_attempts(student_id, school_id=school_id)
        scored = [a for a in attempts if a.score is not None and a.max_score > 0]
        overall = (
            round(sum((a.score or 0) / a.max_score for a in scored) / len(scored) * 100, 1)
            if scored
            else 0.0
        )

        practice_data = await self.get_practice_interactions(student_id)

        referenced_qids: set[UUID] = set()
        for qid_str in practice_data:
            try:
                referenced_qids.add(UUID(qid_str))
            except ValueError:
                continue
        for attempt in attempts:
            if isinstance(attempt.answers, dict):
                for qid_str in attempt.answers:
                    try:
                        referenced_qids.add(UUID(str(qid_str)))
                    except ValueError:
                        continue
            for qid_str in _extract_marks_map(attempt.question_scores):
                try:
                    referenced_qids.add(UUID(qid_str))
                except ValueError:
                    continue

        questions_map = await self.papers.get_questions(list(referenced_qids), school_id=school_id)
        questions_by_id = {str(qid): q for qid, q in questions_map.items()}
        interaction_data = self._interaction_data(attempts, questions_by_id=questions_by_id)
        _merge_stats(interaction_data, practice_data)

        subject_stats: dict[str, dict[str, float]] = {}
        chapter_stats: dict[tuple[str, str], dict[str, float]] = {}

        for qid_str, stats in interaction_data.items():
            q = questions_by_id.get(qid_str)
            if not q:
                continue
            att_count = int(stats.get("attempts", 0))
            corr_count = int(stats.get("correct", 0))
            if att_count <= 0:
                continue
            s_entry = subject_stats.setdefault(q.subject, {"attempts": 0.0, "correct": 0.0})
            s_entry["attempts"] += att_count
            s_entry["correct"] += corr_count
            c_entry = chapter_stats.setdefault((q.subject, q.chapter), {"attempts": 0.0, "correct": 0.0})
            c_entry["attempts"] += att_count
            c_entry["correct"] += corr_count

        # Fallback for graded attempts that have an overall score but no per-question breakdown.
        if not subject_stats and scored:
            exams = await self.exams.list_exams(school_id=school_id)
            exams_by_id = {e.id: e for e in exams}
            for attempt in scored:
                exam = exams_by_id.get(attempt.exam_id)
                if not exam:
                    continue
                s_entry = subject_stats.setdefault(exam.subject, {"attempts": 0.0, "correct": 0.0})
                s_entry["attempts"] += 1.0
                s_entry["correct"] += (attempt.score or 0.0) / attempt.max_score

        subject_accuracy = [
            {
                "subject": subj,
                "attempts": int(vals["attempts"]),
                "correct": int(round(vals["correct"])),
                "accuracy_percent": round((vals["correct"] / vals["attempts"]) * 100, 1)
                if vals["attempts"] > 0
                else 0.0,
            }
            for subj, vals in sorted(subject_stats.items())
        ]
        chapter_accuracy = [
            {
                "subject": subj,
                "chapter": chap,
                "attempts": int(vals["attempts"]),
                "correct": int(round(vals["correct"])),
                "accuracy_percent": round((vals["correct"] / vals["attempts"]) * 100, 1)
                if vals["attempts"] > 0
                else 0.0,
            }
            for (subj, chap), vals in sorted(chapter_stats.items())
        ]

        return {
            "total_attempts": len(attempts),
            "overall_accuracy_percent": overall,
            "subject_accuracy": subject_accuracy,
            "chapter_accuracy": chapter_accuracy,
            "recent_attempts": attempts[:5],
        }

    @staticmethod
    def _interaction_data(
        attempts: list,
        questions_by_id: dict[str, object] | None = None,
    ) -> dict[str, dict]:
        """Build per-question interaction stats from ExamAttempt answers and question_scores."""
        stats: dict[str, dict] = {}
        q_lookup = questions_by_id or {}

        for attempt in attempts:
            if getattr(attempt, "status", None) == "In Progress":
                continue

            answers = attempt.answers if isinstance(getattr(attempt, "answers", None), dict) else {}
            marks_map = _extract_marks_map(getattr(attempt, "question_scores", None))

            answered_qids = {str(qid) for qid, ans in answers.items() if str(ans).strip() != ""}
            all_qids = answered_qids | set(marks_map.keys())
            if not all_qids:
                continue

            started_at = getattr(attempt, "started_at", None)
            submitted_at = getattr(attempt, "submitted_at", None)
            per_q_sec = 0.0
            if started_at is not None and submitted_at is not None:
                total_sec = max(0.0, (submitted_at - started_at).total_seconds())
                per_q_sec = round(total_sec / len(all_qids), 2)

            attempt_score = getattr(attempt, "score", None)
            attempt_max = getattr(attempt, "max_score", 0) or 0
            full_marks_attempt = attempt_score is not None and attempt_max > 0 and attempt_score >= attempt_max

            for qid in all_qids:
                entry = stats.setdefault(qid, {"attempts": 0, "correct": 0, "time_sec": 0.0})
                entry["attempts"] += 1
                entry["time_sec"] = round(float(entry["time_sec"]) + per_q_sec, 2)

                question = q_lookup.get(qid)
                if qid in marks_map:
                    awarded = marks_map[qid]
                    q_max = getattr(question, "marks", None)
                    if q_max and q_max > 0:
                        is_correct = awarded >= 0.5 * q_max
                    else:
                        is_correct = awarded > 0
                    if is_correct:
                        entry["correct"] += 1
                elif qid in answered_qids:
                    correct_opt = getattr(question, "correct_option", None)
                    if correct_opt is not None:
                        selected = _normalize_option(answers[qid])
                        if selected is not None and selected == correct_opt:
                            entry["correct"] += 1
                    elif full_marks_attempt:
                        entry["correct"] += 1

        return stats
