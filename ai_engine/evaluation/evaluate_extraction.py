"""Question-separation and marks accuracy of the project's extraction (target >= 85%).

Runs the rule-based `backend/app/services/extraction.parse_with_rules` over each labelled paper's
text (the Gemini path needs a network and a key, so it is not part of the offline acceptance run).
The ai_engine splitter is scored too when --splitter is given.
"""

from __future__ import annotations

from ai_engine.evaluation.app_bridge import parse_with_rules
from ai_engine.evaluation.labelled import paper_pages
from ai_engine.evaluation.metrics import EXTRACTION_TARGET, prf, separation_scores


def _splitter_questions(pages: list[str]) -> list[dict]:
    from ai_engine.question_extraction.splitter import QuestionSplitter

    return QuestionSplitter(use_llm_fallback=False).split_questions(pages)


def evaluate_extraction(papers: list[dict], use_splitter: bool = False) -> dict:
    extractors = {"rules": parse_with_rules}
    if use_splitter:
        extractors["splitter"] = _splitter_questions
    report: dict = {"target_f1": EXTRACTION_TARGET, "extractors": {}}
    for name, fn in extractors.items():
        per_paper, tp, fp, fn_count, marks_ok = [], 0, 0, 0, 0
        for paper in papers:
            try:
                predicted = fn(paper_pages(paper))
                error = None
            except Exception as exc:  # a crash is a result, not a reason to stop the run
                predicted, error = [], f"{type(exc).__name__}: {exc}"
            scores = separation_scores(paper["questions"], predicted)
            per_paper.append({"paper_id": paper["paper_id"], "gold": len(paper["questions"]), "predicted": len(predicted), "error": error, **scores})
            tp += scores["tp"]
            fp += scores["fp"]
            fn_count += scores["fn"]
            marks_ok += scores["marks_correct"]
        overall = prf(tp, fp, fn_count)
        overall["marks_accuracy"] = round(marks_ok / tp, 4) if tp else 0.0
        overall["papers"] = len(papers)
        overall["meets_target"] = overall["f1"] >= EXTRACTION_TARGET and overall["marks_accuracy"] >= EXTRACTION_TARGET
        report["extractors"][name] = {"overall": overall, "per_paper": per_paper}
    return report
