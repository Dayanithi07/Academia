"""Subject / chapter / topic accuracy and confidence calibration (target >= 80%).

By default NO subject hint is given, because the current classifier returns its hints verbatim and
a hinted run would measure the hint, not the model. Use --use-hints to mimic the upload form.
"""

from __future__ import annotations

from ai_engine.evaluation.metrics import CLASSIFICATION_TARGET, accuracy, calibration_buckets, expected_calibration_error

LEVELS = ("subject", "chapter", "topic")


def _classify(clf, text: str, paper: dict, use_hints: bool):
    kwargs = {"board_hint": paper["board"]}
    if use_hints:
        kwargs["subject_hint"] = paper["subject"]
    try:
        return clf.classify(text, **kwargs)
    except TypeError:  # older/newer signature without these keywords
        return clf.classify(text)


def _same(a, b) -> bool:
    return str(a or "").strip().lower() == str(b or "").strip().lower()


def evaluate_classification(papers: list[dict], classifier=None, use_hints: bool = False) -> dict:
    if classifier is None:
        from ai_engine.classification.classifier import SyllabusClassifier

        classifier = SyllabusClassifier()
    counts = {lvl: [0, 0] for lvl in LEVELS}  # correct, total
    rows: list[tuple[float, bool]] = []  # confidence vs "whole chain right"
    review_flags = {"needs_review": 0, "known": 0, "needs_review_and_wrong": 0, "wrong": 0}
    confusions: dict[str, int] = {}
    per_paper = []
    for paper in papers:
        pc = 0
        for q in paper["questions"]:
            pred = _classify(classifier, q["text"], paper, use_hints)
            ok_all = True
            for lvl in LEVELS:
                gold = paper["subject"] if lvl == "subject" else q[lvl]
                good = _same(getattr(pred, lvl, None), gold)
                counts[lvl][0] += good
                counts[lvl][1] += 1
                ok_all &= good
                if not good and lvl == "chapter":
                    key = f"{gold} -> {getattr(pred, lvl, None)}"
                    confusions[key] = confusions.get(key, 0) + 1
            pc += ok_all
            rows.append((float(getattr(pred, "confidence", 0.0) or 0.0), ok_all))
            flag = getattr(pred, "needs_review", None)
            if flag is not None:
                review_flags["known"] += 1
                review_flags["needs_review"] += bool(flag)
                review_flags["wrong"] += (not ok_all)
                review_flags["needs_review_and_wrong"] += bool(flag) and not ok_all
        per_paper.append({"paper_id": paper["paper_id"], "chain_accuracy": accuracy(pc, len(paper["questions"]))})
    levels = {lvl: {"correct": c, "total": t, "accuracy": accuracy(c, t)} for lvl, (c, t) in counts.items()}
    report = {
        "target_accuracy": CLASSIFICATION_TARGET,
        "use_hints": use_hints,
        "levels": levels,
        "meets_target": levels["subject"]["accuracy"] >= CLASSIFICATION_TARGET and levels["chapter"]["accuracy"] >= CLASSIFICATION_TARGET,
        "chain_accuracy": accuracy(sum(ok for _c, ok in rows), len(rows)),
        "calibration": calibration_buckets(rows),
        "expected_calibration_error": expected_calibration_error(rows),
        "top_chapter_confusions": sorted(confusions.items(), key=lambda kv: -kv[1])[:10],
        "per_paper": per_paper,
    }
    if review_flags["known"]:
        wrong, caught = review_flags["wrong"], review_flags["needs_review_and_wrong"]
        report["needs_review"] = {
            "flagged": review_flags["needs_review"], "of": review_flags["known"],
            "wrong_caught_by_flag": accuracy(caught, wrong),
        }
    return report
