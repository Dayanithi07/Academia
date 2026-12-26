"""Run every evaluation over a directory of labelled papers; write report.json and report.md.

    python -m ai_engine.evaluation.run_all --papers path/to/labelled --out reports/
    python -m ai_engine.evaluation.run_all --synthetic --out reports/   # harness check only
"""

from __future__ import annotations

import argparse
import json
import sys
import tempfile
from pathlib import Path

from ai_engine.evaluation.evaluate_classification import evaluate_classification
from ai_engine.evaluation.evaluate_duplicates import evaluate_duplicates
from ai_engine.evaluation.evaluate_extraction import evaluate_extraction
from ai_engine.evaluation.evaluate_recommender import evaluate_recommender
from ai_engine.evaluation.labelled import is_synthetic, load_papers
from ai_engine.evaluation.metrics import EXTRACTION_TARGET

BANNER = "!" * 70 + "\n  SYNTHETIC DATA - NOT THE ACCEPTANCE RESULT\n" + "!" * 70
MIN_PAPERS = 20


def run(papers: list[dict], use_hints: bool = False, use_splitter: bool = False, recommender: bool = True) -> dict:
    synthetic = [is_synthetic(p) for p in papers]
    report = {
        "papers": len(papers),
        "synthetic": any(synthetic),
        "all_synthetic": bool(papers) and all(synthetic),
        "acceptance_ready": bool(papers) and not any(synthetic) and len(papers) >= MIN_PAPERS,
        "extraction": evaluate_extraction(papers, use_splitter),
        "classification": evaluate_classification(papers, use_hints=use_hints),
        "duplicates": evaluate_duplicates(papers),
    }
    if recommender:
        report["recommender"] = evaluate_recommender()
    return report


def _pct(x) -> str:
    return "n/a" if x is None else f"{x * 100:.1f}%"


def to_markdown(r: dict) -> str:
    out = []
    if r["synthetic"]:
        out += ["```", BANNER, "```", ""]
    out += ["# Academia AI evaluation report", "",
            f"Papers: {r['papers']} (acceptance needs >= {MIN_PAPERS} real, teacher-labelled papers). "
            f"Acceptance-ready input: {'yes' if r['acceptance_ready'] else 'NO'}", ""]
    out += [f"## Extraction (target F1 and marks accuracy >= {_pct(EXTRACTION_TARGET)})", "",
            "| extractor | precision | recall | F1 | marks acc. | meets target |", "|---|---|---|---|---|---|"]
    for name, ex in r["extraction"]["extractors"].items():
        o = ex["overall"]
        out.append(f"| {name} | {_pct(o['precision'])} | {_pct(o['recall'])} | {_pct(o['f1'])} | {_pct(o['marks_accuracy'])} | {'yes' if o['meets_target'] else 'NO'} |")
    worst = sorted(r["extraction"]["extractors"]["rules"]["per_paper"], key=lambda p: p["f1"])[:3]
    out += ["", "Lowest-scoring papers (rules): " + ", ".join(f"{p['paper_id']} (F1 {_pct(p['f1'])})" for p in worst), ""]
    c = r["classification"]
    out += [f"## Classification (target subject and chapter >= {_pct(c['target_accuracy'])}; hints {'on' if c['use_hints'] else 'off'})", "",
            "| level | correct / total | accuracy |", "|---|---|---|"]
    out += [f"| {lvl} | {v['correct']} / {v['total']} | {_pct(v['accuracy'])} |" for lvl, v in c["levels"].items()]
    out += ["", f"Meets target: {'yes' if c['meets_target'] else 'NO'}. Whole-chain accuracy {_pct(c['chain_accuracy'])}. "
            f"Expected calibration error {c['expected_calibration_error']}.", "",
            "| confidence | n | accuracy | mean confidence | gap |", "|---|---|---|---|---|"]
    out += [f"| {b['range']} | {b['n']} | {_pct(b['accuracy'])} | {_pct(b['mean_confidence'])} | {'n/a' if b['gap'] is None else b['gap']} |" for b in c["calibration"]]
    if "needs_review" in c:
        nr = c["needs_review"]
        out += ["", f"needs_review flagged {nr['flagged']} of {nr['of']}; it caught {_pct(nr['wrong_caught_by_flag'])} of the wrong predictions."]
    d = r["duplicates"]
    out += ["", f"## Duplicate detection ({d['pairs']} labelled pairs)", "",
            "| threshold | precision | recall | F1 | TP | FP | FN |", "|---|---|---|---|---|---|---|"]
    out += [f"| {s['threshold']} | {_pct(s['precision'])} | {_pct(s['recall'])} | {_pct(s['f1'])} | {s['tp']} | {s['fp']} | {s['fn']} |" for s in d["sweep"]]
    rec = d["recommended"]
    if rec:
        out += ["", f"Recommended threshold: **{rec['threshold']}** ({rec['rule']}); precision {_pct(rec['precision'])}, recall {_pct(rec['recall'])}. "
                f"Current default 0.85: precision {_pct(d['current_default_0.85']['precision'])}, recall {_pct(d['current_default_0.85']['recall'])}."]
    if "recommender" in r:
        rc = r["recommender"]
        out += ["", "## Recommender (offline, simulated students - always synthetic)", ""]
        cols = [k for k in rc["table"][0] if k != "method"]
        out += ["| method | " + " | ".join(cols) + " |", "|---" * (len(cols) + 1) + "|"]
        out += [f"| {row['method']} | " + " | ".join(str(row[c]) for c in cols) + " |" for row in rc["table"]]
    out.append("")
    return "\n".join(out)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--papers", help="directory of labelled paper JSON files")
    ap.add_argument("--synthetic", action="store_true", help="generate and evaluate the synthetic fixture set")
    ap.add_argument("--out", default="evaluation_reports", help="output directory")
    ap.add_argument("--use-hints", action="store_true", help="give the classifier the true subject as a hint")
    ap.add_argument("--splitter", action="store_true", help="also score ai_engine's QuestionSplitter")
    ap.add_argument("--no-recommender", action="store_true")
    args = ap.parse_args(argv)
    if bool(args.papers) == bool(args.synthetic):
        ap.error("give exactly one of --papers or --synthetic")
    if args.synthetic:
        from ai_engine.evaluation.synthetic import write_papers

        directory = Path(tempfile.mkdtemp(prefix="synthetic_papers_"))
        write_papers(directory)
    else:
        directory = Path(args.papers)
    papers = load_papers(directory)
    if not papers:
        ap.error(f"no labelled papers found in {directory}")
    report = run(papers, args.use_hints, args.splitter, not args.no_recommender)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    markdown = to_markdown(report)
    (out / "report.md").write_text(markdown, encoding="utf-8")
    print(markdown)
    print(f"wrote {out / 'report.json'} and {out / 'report.md'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
