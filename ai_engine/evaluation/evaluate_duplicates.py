"""Duplicate-detection precision/recall/F1 over a threshold sweep from labelled pairs."""

from __future__ import annotations

from ai_engine.duplicate_detection.detector import cosine_similarity
from ai_engine.evaluation.metrics import prf, recommend_threshold, threshold_sweep

DEFAULT_THRESHOLDS = [round(0.30 + 0.05 * i, 2) for i in range(14)] + [0.97, 0.99]


def score_pairs(papers: list[dict], embedder=None, positive: tuple[str, ...] = ("same", "reworded")) -> list[dict]:
    if embedder is None:
        from ai_engine.duplicate_detection.embedder import TextEmbedder

        embedder = TextEmbedder()
    rows = []
    for paper in papers:
        qs = paper["questions"]
        for i, j, kind in paper.get("duplicate_pairs", []):
            sim = cosine_similarity(embedder.embed(qs[i]["text"]), embedder.embed(qs[j]["text"]))
            rows.append({"paper_id": paper["paper_id"], "i": i, "j": j, "kind": kind, "similarity": round(sim, 4), "duplicate": kind in positive})
    return rows


def evaluate_duplicates(papers: list[dict], embedder=None, thresholds: list[float] | None = None,
                        positive: tuple[str, ...] = ("same", "reworded"), min_precision: float = 0.9) -> dict:
    rows = score_pairs(papers, embedder, positive)
    sweep = threshold_sweep([(r["similarity"], r["duplicate"]) for r in rows], thresholds or DEFAULT_THRESHOLDS)
    by_kind = {}
    for kind in ("same", "reworded", "different"):
        sims = [r["similarity"] for r in rows if r["kind"] == kind]
        by_kind[kind] = {"n": len(sims), "mean": round(sum(sims) / len(sims), 4) if sims else None,
                         "min": min(sims) if sims else None, "max": max(sims) if sims else None}
    current = prf(*_counts(rows, 0.85))
    return {
        "pairs": len(rows),
        "positive_kinds": list(positive),
        "similarity_by_kind": by_kind,
        "sweep": sweep,
        "recommended": recommend_threshold(sweep, min_precision),
        "current_default_0.85": {"threshold": 0.85, **current},
        "caveat": None if rows else "no labelled pairs were supplied",
    }


def _counts(rows: list[dict], t: float) -> tuple[int, int, int]:
    tp = sum(1 for r in rows if r["similarity"] >= t and r["duplicate"])
    fp = sum(1 for r in rows if r["similarity"] >= t and not r["duplicate"])
    fn = sum(1 for r in rows if r["similarity"] < t and r["duplicate"])
    return tp, fp, fn
