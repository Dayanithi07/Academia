"""Pure metric helpers shared by the evaluation scripts. No I/O, no project imports."""

from __future__ import annotations

import re
from difflib import SequenceMatcher

EXTRACTION_TARGET = 0.85
CLASSIFICATION_TARGET = 0.80


def prf(tp: int, fp: int, fn: int) -> dict:
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {
        "tp": tp, "fp": fp, "fn": fn,
        "precision": round(precision, 4), "recall": round(recall, 4), "f1": round(f1, 4),
    }


def normalize(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]+", " ", str(text).lower())).strip()


def text_similarity(a: str, b: str) -> float:
    return SequenceMatcher(None, normalize(a), normalize(b)).ratio()


def match_questions(gold: list[str], predicted: list[str], min_similarity: float = 0.8) -> list[tuple[int, int]]:
    """Greedy one-to-one matching of predicted to gold question texts by text similarity.

    Returns (gold_index, predicted_index) pairs. Best-scoring pairs are taken first so one
    prediction can never be credited to two gold questions.
    """
    scored = []
    for gi, g in enumerate(gold):
        for pi, p in enumerate(predicted):
            sim = text_similarity(g, p)
            if sim >= min_similarity:
                scored.append((sim, gi, pi))
    scored.sort(key=lambda t: (-t[0], t[1], t[2]))
    used_g: set[int] = set()
    used_p: set[int] = set()
    pairs = []
    for _sim, gi, pi in scored:
        if gi in used_g or pi in used_p:
            continue
        used_g.add(gi)
        used_p.add(pi)
        pairs.append((gi, pi))
    return sorted(pairs)


def separation_scores(gold: list[dict], predicted: list[dict], min_similarity: float = 0.8) -> dict:
    """Question-separation precision/recall/F1 plus marks accuracy over the matched questions."""
    pairs = match_questions([q["text"] for q in gold], [q.get("stem") or q.get("text", "") for q in predicted], min_similarity)
    tp = len(pairs)
    marks_ok = sum(1 for gi, pi in pairs if _as_int(gold[gi].get("marks")) == _as_int(predicted[pi].get("marks")))
    out = prf(tp, len(predicted) - tp, len(gold) - tp)
    out["matched"] = tp
    out["marks_correct"] = marks_ok
    out["marks_accuracy"] = round(marks_ok / tp, 4) if tp else 0.0
    return out


def _as_int(value) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def accuracy(correct: int, total: int) -> float:
    return round(correct / total, 4) if total else 0.0


def calibration_buckets(rows: list[tuple[float, bool]], edges: tuple[float, ...] = (0.0, 0.5, 0.7, 0.85, 1.0001)) -> list[dict]:
    """Accuracy per confidence bucket from (confidence, was_correct) rows, plus the bucket's
    mean confidence and the gap (mean confidence - accuracy; positive = over-confident)."""
    out = []
    for lo, hi in zip(edges, edges[1:]):
        bucket = [(c, ok) for c, ok in rows if lo <= c < hi]
        n = len(bucket)
        acc = sum(ok for _c, ok in bucket) / n if n else None
        mean_conf = sum(c for c, _ok in bucket) / n if n else None
        out.append({
            "range": f"[{lo:.2f}, {min(hi, 1.0):.2f}{']' if hi > 1 else ')'}",
            "n": n,
            "accuracy": None if acc is None else round(acc, 4),
            "mean_confidence": None if mean_conf is None else round(mean_conf, 4),
            "gap": None if acc is None else round(mean_conf - acc, 4),
        })
    return out


def expected_calibration_error(rows: list[tuple[float, bool]], bins: int = 10) -> float:
    if not rows:
        return 0.0
    total = len(rows)
    ece = 0.0
    for b in range(bins):
        lo, hi = b / bins, (b + 1) / bins
        bucket = [(c, ok) for c, ok in rows if lo <= c < hi or (b == bins - 1 and c == 1.0)]
        if bucket:
            acc = sum(ok for _c, ok in bucket) / len(bucket)
            conf = sum(c for c, _ok in bucket) / len(bucket)
            ece += len(bucket) / total * abs(acc - conf)
    return round(ece, 4)


def threshold_sweep(scored_pairs: list[tuple[float, bool]], thresholds: list[float]) -> list[dict]:
    """Precision/recall/F1 for 'similarity >= threshold means duplicate' at each threshold.

    scored_pairs: (similarity, is_true_duplicate).
    """
    rows = []
    for t in thresholds:
        tp = sum(1 for s, y in scored_pairs if s >= t and y)
        fp = sum(1 for s, y in scored_pairs if s >= t and not y)
        fn = sum(1 for s, y in scored_pairs if s < t and y)
        rows.append({"threshold": round(t, 4), **prf(tp, fp, fn)})
    return rows


def recommend_threshold(sweep: list[dict], min_precision: float = 0.9) -> dict | None:
    """Pick the threshold with the best recall among those meeting min_precision (duplicates are
    only flagged, never deleted, so recall matters, but reviewers drown in false alarms).
    Falls back to best F1 when none meets the precision floor. Ties go to the higher threshold."""
    if not sweep:
        return None
    ok = [r for r in sweep if r["precision"] >= min_precision and (r["tp"] + r["fp"]) > 0]
    pool, rule = (ok, f"best recall with precision >= {min_precision}") if ok else (sweep, "best F1 (no threshold met the precision floor)")
    best = max(pool, key=lambda r: ((r["recall"] if ok else r["f1"]), r["f1"], r["threshold"]))
    return {**best, "rule": rule}


def precision_recall_at_k(ranked_topics: list[str], relevant: set[str], k: int) -> tuple[float, float]:
    """ranked_topics: topic of each recommended item, best first. Precision = share of the top-k
    items on a relevant topic; recall = share of relevant topics covered by the top-k."""
    top = ranked_topics[:k]
    if not top:
        return 0.0, 0.0
    hits = sum(1 for t in top if t in relevant)
    covered = len(set(top) & relevant)
    return hits / len(top), (covered / len(relevant) if relevant else 0.0)
