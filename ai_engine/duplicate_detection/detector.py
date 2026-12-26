from __future__ import annotations

from collections.abc import Callable, Hashable, Iterable, Sequence
from dataclasses import dataclass
from difflib import SequenceMatcher
import math
import re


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

    def find_pairs(
        self,
        new_items: Sequence[tuple[Hashable, list[float]]],
        existing_items: Iterable[tuple[Hashable, list[float]]],
        skip_pairs: Iterable[tuple[Hashable, Hashable]] = (),
    ) -> list[DuplicatePair]:
        """Embedding version of ``find_duplicate_pairs`` (new-vs-existing and new-vs-new)."""
        return find_duplicate_pairs(new_items, existing_items, cosine_similarity, self.threshold, skip_pairs)


@dataclass
class DuplicatePair:
    """source = the older/existing question, candidate = the newer one that may be a duplicate."""

    source_id: Hashable
    candidate_id: Hashable
    similarity_score: float


def normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", text.lower())).strip()


def text_similarity(a: str, b: str) -> float:
    """Lightweight stem similarity: max of sequence ratio and token Jaccard (no embeddings)."""
    na, nb = normalize_text(a), normalize_text(b)
    if not na or not nb:
        return 0.0
    seq = SequenceMatcher(None, na, nb).ratio()
    ta, tb = set(na.split()), set(nb.split())
    return max(seq, len(ta & tb) / max(1, len(ta | tb)))


def find_duplicate_pairs(
    new_items: Sequence[tuple[Hashable, object]],
    existing_items: Iterable[tuple[Hashable, object]],
    similarity: Callable[[object, object], float],
    threshold: float,
    skip_pairs: Iterable[tuple[Hashable, Hashable]] = (),
) -> list[DuplicatePair]:
    """Compare new items with existing ones AND with each other; one pair per unordered pair.

    Shared by the API (text similarity) and the worker (embedding cosine). Pairs already in
    ``skip_pairs`` (in either direction) are skipped. Nothing is ever deleted.
    """
    seen = {frozenset(pair) for pair in skip_pairs}
    pairs: list[DuplicatePair] = []

    def consider(source: tuple[Hashable, object], candidate: tuple[Hashable, object]) -> None:
        key = frozenset((source[0], candidate[0]))
        if len(key) < 2 or key in seen:
            return
        score = similarity(source[1], candidate[1])
        if score >= threshold:
            seen.add(key)
            pairs.append(DuplicatePair(source[0], candidate[0], round(score, 4)))

    existing = list(existing_items)
    for index, item in enumerate(new_items):
        for other in existing:
            consider(other, item)
        for earlier in new_items[:index]:
            consider(earlier, item)
    return pairs
