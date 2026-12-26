"""Load and validate labelled papers (format in labels_schema.md)."""

from __future__ import annotations

import json
from pathlib import Path

REQUIRED_Q = ("number", "text", "marks", "chapter", "topic", "difficulty")
KINDS = ("same", "reworded", "different")


def validate_paper(paper: dict) -> list[str]:
    """Return a list of problems; empty means valid."""
    errs: list[str] = []
    for key in ("paper_id", "board", "class_level", "subject", "questions"):
        if key not in paper:
            errs.append(f"missing '{key}'")
    if errs:
        return errs
    if paper["board"] not in ("CBSE", "ICSE"):
        errs.append("board must be CBSE or ICSE")
    if paper["class_level"] not in (10, 12):
        errs.append("class_level must be 10 or 12")
    if not isinstance(paper["questions"], list) or not paper["questions"]:
        errs.append("questions must be a non-empty list")
        return errs
    for i, q in enumerate(paper["questions"]):
        for key in REQUIRED_Q:
            if key not in q:
                errs.append(f"question {i}: missing '{key}'")
        if q.get("difficulty") not in ("Easy", "Medium", "Hard"):
            errs.append(f"question {i}: bad difficulty")
        if not isinstance(q.get("marks"), int) or not 1 <= q["marks"] <= 20:
            errs.append(f"question {i}: marks must be an integer 1-20")
    n = len(paper["questions"])
    for pair in paper.get("duplicate_pairs", []):
        if len(pair) != 3 or pair[2] not in KINDS or not all(isinstance(x, int) and 0 <= x < n for x in pair[:2]):
            errs.append(f"bad duplicate pair {pair}")
    if "pdf" not in paper and "pages" not in paper:
        errs.append("need 'pdf' or 'pages' as the extraction input")
    return errs


def is_synthetic(paper: dict) -> bool:
    return bool(paper.get("synthetic")) or str(paper.get("paper_id", "")).startswith("synthetic_")


def load_papers(directory: str | Path) -> list[dict]:
    """Load every *.json paper in a directory (sorted). Raises ValueError listing all problems."""
    root = Path(directory)
    papers, problems = [], []
    for path in sorted(root.glob("*.json")):
        if path.name.startswith("_"):
            continue
        paper = json.loads(path.read_text(encoding="utf-8"))
        errs = validate_paper(paper)
        if errs:
            problems.append(f"{path.name}: {'; '.join(errs)}")
            continue
        paper["_path"] = str(path)
        papers.append(paper)
    if problems:
        raise ValueError("invalid labelled papers:\n" + "\n".join(problems))
    return papers


def paper_pages(paper: dict) -> list[str]:
    """Extraction input text: given pages, else text layer of the PDF next to the JSON."""
    if "pages" in paper:
        return list(paper["pages"])
    from ai_engine.evaluation.app_bridge import pdf_pages

    path = Path(paper["_path"]).parent / paper["pdf"]
    return pdf_pages(path.read_bytes())
