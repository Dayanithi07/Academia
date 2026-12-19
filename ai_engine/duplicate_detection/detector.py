from __future__ import annotations

from dataclasses import dataclass
import math


@dataclass
class DuplicateCandidate:
    candidate_question_id: str
    similarity_score: float


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


class DuplicateDetector:
    """Flags semantic duplicates above threshold; NEVER auto-deletes questions."""

    def __init__(self, threshold: float = 0.85) -> None:
        self.threshold = threshold

    def find_duplicates(
        self,
        target_embedding: list[float],
        existing_items: list[tuple[str, list[float]]],
    ) -> list[DuplicateCandidate]:
        flagged: list[DuplicateCandidate] = []
        for qid, emb in existing_items:
            score = cosine_similarity(target_embedding, emb)
            if score >= self.threshold:
                flagged.append(
                    DuplicateCandidate(
                        candidate_question_id=qid,
                        similarity_score=round(score, 4),
                    )
                )
        flagged.sort(key=lambda c: c.similarity_score, reverse=True)
        return flagged
