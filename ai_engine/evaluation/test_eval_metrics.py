"""Unit tests for the evaluation metric code and the harness end to end (synthetic data only)."""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

from ai_engine.evaluation import metrics, run_all, synthetic
from ai_engine.evaluation.evaluate_classification import evaluate_classification
from ai_engine.evaluation.evaluate_duplicates import evaluate_duplicates
from ai_engine.evaluation.evaluate_recommender import evaluate_recommender
from ai_engine.evaluation.labelled import is_synthetic, load_papers, validate_paper


def test_prf_basic_and_zero_division():
    r = metrics.prf(8, 2, 8)
    assert (r["precision"], r["recall"]) == (0.8, 0.5)
    assert r["f1"] == pytest.approx(0.6154, abs=1e-4)
    assert metrics.prf(0, 0, 0)["f1"] == 0.0


def test_match_questions_is_one_to_one_and_ignores_formatting():
    gold = ["State Ohm's law.", "Define resistance."]
    pred = ["state   ohm's LAW", "State Ohm's law", "Define resistance"]
    pairs = metrics.match_questions(gold, pred)
    assert len(pairs) == 2 and len({p for _g, p in pairs}) == 2


def test_separation_scores_counts_merged_and_extra_questions():
    gold = [{"text": "State Ohm's law.", "marks": 2}, {"text": "Define resistance of a conductor.", "marks": 3}]
    pred = [{"stem": "State Ohm's law.", "marks": 2}, {"stem": "Totally unrelated header line here", "marks": 1}]
    s = metrics.separation_scores(gold, pred)
    assert (s["tp"], s["fp"], s["fn"]) == (1, 1, 1)
    assert s["marks_accuracy"] == 1.0


def test_marks_accuracy_only_over_matched():
    gold = [{"text": "State Ohm's law.", "marks": 2}]
    pred = [{"stem": "State Ohm's law.", "marks": 5}]
    assert metrics.separation_scores(gold, pred)["marks_accuracy"] == 0.0


def test_calibration_buckets_and_ece():
    rows = [(0.9, True), (0.9, True), (0.9, False), (0.6, False), (0.6, False)]
    buckets = {b["range"]: b for b in metrics.calibration_buckets(rows)}
    top = buckets["[0.85, 1.00]"]
    assert top["n"] == 3 and top["accuracy"] == pytest.approx(0.6667, abs=1e-4)
    assert top["gap"] > 0  # over-confident
    assert metrics.expected_calibration_error([(1.0, True), (0.0, False)]) == 0.0
    assert metrics.expected_calibration_error([(1.0, False)]) == 1.0


def test_threshold_sweep_and_recommendation():
    pairs = [(0.95, True), (0.80, True), (0.60, False), (0.40, False)]
    sweep = metrics.threshold_sweep(pairs, [0.5, 0.7, 0.9, 0.99])
    by_t = {r["threshold"]: r for r in sweep}
    assert by_t[0.5]["precision"] == pytest.approx(0.6667, abs=1e-4) and by_t[0.5]["recall"] == 1.0
    assert by_t[0.7]["precision"] == 1.0 and by_t[0.7]["recall"] == 1.0
    assert metrics.recommend_threshold(sweep, 0.9)["threshold"] == 0.7
    assert metrics.recommend_threshold([], 0.9) is None


def test_precision_recall_at_k():
    p, r = metrics.precision_recall_at_k(["a", "a", "b", "c"], {"a", "c"}, 3)
    assert p == pytest.approx(2 / 3) and r == 0.5
    assert metrics.precision_recall_at_k([], {"a"}, 3) == (0.0, 0.0)


def test_synthetic_generation_is_deterministic_and_valid():
    a, b = synthetic.make_papers(5), synthetic.make_papers(5)
    assert a == b
    assert all(validate_paper(p) == [] and is_synthetic(p) for p in a)
    assert all(p["paper_id"].startswith("synthetic_") for p in a)


def test_validate_paper_reports_problems():
    assert validate_paper({"paper_id": "x"})
    bad = synthetic.make_paper(0)
    bad["duplicate_pairs"] = [[0, 99, "same"]]
    assert any("bad duplicate pair" in e for e in validate_paper(bad))


def test_classification_with_fake_classifier_and_review_flag():
    papers = synthetic.make_papers(2)

    class Perfect:
        def __init__(self):
            self.table = {q["text"]: (p["subject"], q["chapter"], q["topic"]) for p in papers for q in p["questions"]}

        def classify(self, text, **_kw):
            s, c, t = self.table[text]
            return SimpleNamespace(subject=s, chapter=c, topic=t, confidence=0.95, needs_review=False)

    rep = evaluate_classification(papers, Perfect())
    assert rep["meets_target"] and rep["chain_accuracy"] == 1.0
    assert rep["expected_calibration_error"] == pytest.approx(0.05, abs=1e-3)


def test_duplicates_report_has_sweep_and_recommendation():
    rep = evaluate_duplicates(synthetic.make_papers(6))
    assert rep["pairs"] > 0 and rep["recommended"] is not None
    assert rep["similarity_by_kind"]["same"]["min"] == pytest.approx(1.0, abs=1e-3)
    thresholds = [r["threshold"] for r in rep["sweep"]]
    assert thresholds == sorted(thresholds)


def test_recommender_warm_beats_random_on_synthetic_students():
    rep = evaluate_recommender(n_students=120, seed=3)
    rows = {r["method"]: r for r in rep["table"]}
    assert rep["synthetic"] is True
    assert rows["warm"]["precision@6"] > rows["random"]["precision@6"]
    assert rows["warm"]["precision@6"] > rows["cold"]["precision@6"]


def test_run_all_cli_prints_synthetic_banner_and_writes_reports(tmp_path, capsys):
    assert run_all.main(["--synthetic", "--out", str(tmp_path), "--no-recommender"]) == 0
    assert "SYNTHETIC DATA - NOT THE ACCEPTANCE RESULT" in capsys.readouterr().out
    report = json.loads((tmp_path / "report.json").read_text(encoding="utf-8"))
    assert report["synthetic"] and not report["acceptance_ready"]
    assert "SYNTHETIC DATA" in (tmp_path / "report.md").read_text(encoding="utf-8")


def test_no_banner_for_non_synthetic_papers(tmp_path):
    papers = synthetic.make_papers(2)
    for p in papers:
        p["synthetic"] = False
        p["paper_id"] = p["paper_id"].replace("synthetic_", "real_")
        (tmp_path / f"{p['paper_id']}.json").write_text(json.dumps(p), encoding="utf-8")
    loaded = load_papers(tmp_path)
    md = run_all.to_markdown(run_all.run(loaded, recommender=False))
    assert "SYNTHETIC DATA" not in md
