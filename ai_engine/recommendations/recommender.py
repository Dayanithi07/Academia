"""Syllabus-based question recommender: cold-start and warm-start ranking."""

from __future__ import annotations

from typing import List, Dict, Tuple, Optional

import random


class RecommendationResult:
    """Human-readable result of a recommendation run."""

    def __init__(
        self,
        question_id: str,
        rank: int,
        reason: str,
        syllabus_match: Optional[str] = None,
        topic_difficulty: Optional[float] = None,
    ) -> None:
        self.question_id = question_id
        self.rank = rank
        self.reason = reason
        self.syllabus_match = syllabus_match
        self.topic_difficulty = topic_difficulty

    def __repr__(self) -> str:
        return f"RecommendationResult(qid={self.question_id}, rank={self.rank}, reason='{self.reason}')"


class Recommender:
    """Cold-start syllabus-based and warm-start weak-topic question ranking.

    Cold-start: Rank questions by syllabus coverage when no user interaction data
    is available. Uses syllabus tags and chapter alignment.

    Warm-start: Adjust rankings based on weak-topic detection from user
    interaction data (time spent, attempts, correctness).
    """

    def __init__(
        self,
        syllabus_db: Optional[Dict[str, List[str]]] = None,
        weak_topic_threshold: float = 0.4,
    ) -> None:
        """Initialize the recommender.

        Args:
            syllabus_db: Mapping of question_id -> list of syllabus tags/chapters.
            weak_topic_threshold: Quantile threshold (0-1) to identify weak topics
                from interaction data.
        """
        self.syllabus_db = syllabus_db or {}
        self.weak_topic_threshold = weak_topic_threshold

    def cold_start_rank(
        self,
        question_ids: List[str],
        target_chapters: List[str],
        syllabus_weights: Optional[Dict[str, float]] = None,
    ) -> Tuple[List[str], List[RecommendationResult]]:
        """Rank questions by syllabus coverage (cold-start).

        Questions that match target chapters are ranked higher. Within each
        tier, questions are ordered by weight and then randomly.

        Args:
            question_ids: List of available question IDs to rank.
            target_chapters: Chapters/topics the user is currently focusing on.
            syllabus_weights: Optional per-chapter weights (default: equal).

        Returns:
            Tuple of (ranked_question_ids, list of RecommendationResult).
        """
        if syllabus_weights is None:
            syllabus_weights = {ch: 1.0 for ch in target_chapters}

# Build scoring for each question
        scored: List[Tuple[float, int, str]] = []  # (score, random_tiebreaker, question_id)
        for qid in question_ids:
            tags = self.syllabus_db.get(qid, [])
            match_count = sum(1 for t in tags if t in target_chapters)
            weight_sum = sum(syllabus_weights.get(t, 0.0) for t in tags if t in target_chapters)
            base_score = weight_sum / max(len(tags), 1) if tags else 0.0
            # Random tiebreaker for deterministic but varied ordering
            import random
            tiebreaker = random.random()
            scored.append((base_score, tiebreaker, qid))

        # Sort descending by score, then by tiebreaker
        scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
        ranked_ids = [x[2] for x in scored]

        # Build human-readable reasons
        results: List[RecommendationResult] = []
        for rank, (_, _, qid) in enumerate(ranked_ids, start=1):
            tags = self.syllabus_db.get(qid, [])
            matched = [t for t in tags if t in target_chapters]
            if matched:
                reason = f"Covers syllabus chapters: {', '.join(matched)}"
            else:
                reason = "No direct syllabus match; general practice question"
            results.append(
                RecommendationResult(
                    question_id=qid,
                    rank=rank,
                    reason=reason,
                    syllabus_match=", ".join(matched) if matched else None,
                )
            )

        return ranked_ids, results

    def warm_start_rank(
        self,
        question_ids: List[str],
        interaction_data: Dict[str, Dict],
        syllabus_db: Dict[str, List[str]],
        cold_ranked_ids: List[str],
    ) -> Tuple[List[str], List[RecommendationResult]]:
        """Warm-start ranking adjusted by weak-topic detection.

        Uses interaction data to identify weak topics (low accuracy/low attempts)
        and boosts questions covering those topics higher in the ranking.

        Args:
            question_ids: List of question IDs to rank.
            interaction_data: Per-question stats: {"attempts": int, "correct": int, "time_sec": float}.
            syllabus_db: Mapping of question_id -> list of syllabus tags.
            cold_ranked_ids: The cold-start ranked list from cold_start_rank().

        Returns:
            Tuple of (adjusted_ranked_question_ids, list of RecommendationResult).
        """
        # Compute weak topics across all questions
        topic_performance: Dict[str, float] = {}  # topic -> weakness score (0=strong, 1=weak)
        # Aggregate by syllabus tags
        tag_counts: Dict[str, List[float]] = {}  # tag -> [accuracy, attempts]

        for qid in question_ids:
            tags = syllabus_db.get(qid, [])
            if not tags:
                continue
            stats = interaction_data.get(qid, {"attempts": 0, "correct": 0})
            attempts = max(stats.get("attempts", 0), 1)
            correct = stats.get("correct", 0)
            accuracy = correct / attempts
            for tag in tags:
                if tag not in tag_counts:
                    tag_counts[tag] = []
                tag_counts[tag].append((accuracy, attempts))

        # Compute weakness per topic (low accuracy + low attempts = weak)
        for tag, stats_list in tag_counts.items():
            avg_accuracy = sum(s[0] for s in stats_list) / len(stats_list)
            avg_attempts = sum(s[1] for s in stats_list) / len(stats_list)
            # Weakness: low accuracy AND low attempts -> high weakness score
            weakness = (1.0 - avg_accuracy) * (1.0 / (1.0 + avg_attempts))
            topic_performance[tag] = weakness

        # Identify weak topics (below threshold)
        weak_topics = sorted(topic_performance.items(), key=lambda x: x[1])
        weak_topic_set = set(
            t for t, _ in weak_topics[: max(1, int(len(weak_topics) * self.weak_topic_threshold))]
        )

        # Boost questions covering weak topics
        boosted: List[Tuple[float, int, str]] = []  # (boost_score, tiebreaker, question_id)
        cold_index = {qid: i for i, qid in enumerate(cold_ranked_ids)}

        for qid in question_ids:
            tags = syllabus_db.get(qid, [])
            weak_match = sum(1 for t in tags if t in weak_topic_set)
            # Boost factor: more weak topic matches = higher boost
            boost = weak_match * 0.3  # 0.3 per weak topic match
            tiebreaker = random.random()
            # Also consider cold rank position (lower index = higher rank)
            cold_pos = cold_index.get(qid, len(cold_ranked_ids))
            combined_score = boost - (cold_pos * 0.01)  # small cold rank penalty/preservation
            boosted.append((combined_score, tiebreaker, qid))

        # Sort descending by combined score
        boosted.sort(key=lambda x: x[0], reverse=True)
        ranked_ids = [x[2] for x in boosted]

        # Build human-readable reasons
        results: List[RecommendationResult] = []
        for rank, (_, _, qid) in enumerate(ranked_ids, start=1):
            tags = syllabus_db.get(qid, [])
            weak_matches = [t for t in tags if t in weak_topic_set]
            cold_pos = cold_index.get(qid, len(cold_ranked_ids))

            if weak_matches:
                reason = f"Warm-start: covers weak topic(s) {', '.join(weak_matches)}; cold rank #{cold_pos + 1}"
            elif cold_pos < len(cold_ranked_ids) // 2:
                reason = f"Warm-start: maintained strong cold rank #{cold_pos + 1}"
            else:
                reason = "Warm-start: no weak topic match; standard recommendation"
            results.append(
                RecommendationResult(
                    question_id=qid,
                    rank=rank,
                    reason=reason,
                    syllabus_match=", ".join(weak_matches) if weak_matches else None,
                    topic_difficulty=(
                        topic_performance.get(tags[0] if tags else None, 0.5) if tags else 0.5
                    ),
                )
            )

        return ranked_ids, results