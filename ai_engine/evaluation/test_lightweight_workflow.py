"""Unit tests for the lightweight ingest workflow. No network and no GPU."""

from __future__ import annotations

import os

import pytest

os.environ.pop("GEMINI_API_KEY", None)
os.environ.pop("GOOGLE_API_KEY", None)
os.environ.pop("ACADEMIA_USE_TRANSFORMERS", None)
os.environ.pop("ACADEMIA_ENABLE_PADDLEOCR", None)

from ai_engine.classification.classifier import SyllabusClassifier
from ai_engine.duplicate_detection.detector import DuplicateDetector, cosine_similarity
from ai_engine.duplicate_detection.embedder import EMBEDDING_DIM, TextEmbedder
from ai_engine.pipelines.paper_ingest import PaperIngestWorkflow
from ai_engine.question_extraction.splitter import QuestionSplitter
from ai_engine.recommendations.recommender import Recommender


def test_splitter_keeps_question_numbers_and_trailing_marks():
    splitter = QuestionSplitter(use_llm_fallback=False)
    pages = [
        "General instructions for candidates\n"
        "1. State Ohm's law. (2 marks)\n"
        "2. Derive the expression for drift velocity [5]\n"
        "Chapter 3 Current Electricity\n"
    ]
    questions = splitter.split_questions(pages)
    assert [item["number"] for item in questions] == ["1", "2"]
    assert questions[0]["marks"] == "2"
    assert questions[0]["text"] == "State Ohm's law."
    assert questions[1]["marks"] == "5"
    assert "drift velocity" in questions[1]["text"]
    assert questions[0]["confidence"] >= 0.7


def test_splitter_skips_gemini_when_no_api_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    parsed = QuestionSplitter().parse_question("something ambiguous without a number")
    assert parsed["confidence"] < 0.7
    assert parsed["text"]


def test_classifier_reads_command_verbs():
    classifier = SyllabusClassifier()
    hard = classifier.classify("Derive Gauss's law for an infinitely long charged wire.")
    easy = classifier.classify("Define electric potential.")
    assert hard.difficulty == "Hard"
    assert easy.difficulty == "Easy"
    assert hard.board == "CBSE"


def test_hash_embedder_is_384_and_ranks_paraphrases_closer():
    embedder = TextEmbedder()
    ohm = embedder.embed("State Ohm's law relating voltage current and resistance.")
    paraphrase = embedder.embed("State Ohm law relating voltage current and resistance.")
    other = embedder.embed("Draw the human digestive system and label the pancreas.")
    assert len(ohm) == EMBEDDING_DIM
    assert cosine_similarity(ohm, paraphrase) > cosine_similarity(ohm, other)


def test_detector_flags_above_threshold_and_keeps_both_questions():
    detector = DuplicateDetector(threshold=0.85)
    flagged = detector.find_duplicates(
        [1.0, 0.0, 0.0],
        [("q-near", [0.99, 0.1, 0.0]), ("q-far", [0.0, 1.0, 0.0])],
    )
    assert [item.candidate_question_id for item in flagged] == ["q-near"]
    assert flagged[0].similarity_score >= 0.85


def test_recommender_promotes_weak_topics_without_dropping_ids():
    question_ids = ["q-strong", "q-weak"]
    syllabus = {
        "q-strong": ["Electrostatics"],
        "q-weak": ["Current Electricity"],
    }
    recommender = Recommender(syllabus_db=syllabus, weak_topic_threshold=1.0)
    cold_ranked, cold_results = recommender.cold_start_rank(
        question_ids, ["Current Electricity"]
    )
    assert cold_ranked[0] == "q-weak"
    assert cold_results[0].question_id == "q-weak"

    warm_ranked, warm_results = recommender.warm_start_rank(
        question_ids,
        {
            "q-weak": {"attempts": 4, "correct": 0},
            "q-strong": {"attempts": 4, "correct": 4},
        },
        syllabus,
        cold_ranked,
    )
    assert set(warm_ranked) == set(question_ids)
    assert warm_ranked[0] == "q-weak"
    assert warm_results[0].reason.startswith("Warm-start:")


def test_workflow_on_a_digital_pdf(tmp_path):
    pymupdf = pytest.importorskip("pymupdf")
    pdf_path = tmp_path / "paper.pdf"
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text(
        (72, 72),
        "1. State Ohm's law. (2 marks)\n2. Prove that resistance depends on length. (5 marks)\n",
    )
    doc.save(pdf_path)
    doc.close()

    workflow = PaperIngestWorkflow(splitter=QuestionSplitter(use_llm_fallback=False))
    questions = workflow.extract_questions(
        str(pdf_path),
        board_hint="CBSE",
        subject_hint="Physics",
        chapter_hint="Current Electricity",
        topic_hint="Ohm's Law",
    )
    assert len(questions) == 2
    assert questions[0]["subject"] == "Physics"
    assert questions[1]["difficulty"] == "Hard"
    assert len(questions[0]["embedding"]) == EMBEDDING_DIM
    flagged = workflow.flag_duplicates(
        [{**questions[0], "id": "new"}],
        [("bank-1", questions[0]["embedding"])],
    )
    assert flagged[0]["duplicates"]
    assert flagged[0]["text"]
