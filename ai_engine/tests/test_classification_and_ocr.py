"""Syllabus loader, classifier, per-page OCR, splitter pages and shared duplicate helper. No network."""

from __future__ import annotations

import copy

import pytest

from ai_engine.classification import classifier as classifier_module
from ai_engine.classification.classifier import SyllabusClassifier
from ai_engine.classification.syllabus import Syllabus, SyllabusError, load_syllabus
from ai_engine.classification.train import train_subject
from ai_engine.document_processing import extractor as extractor_module
from ai_engine.document_processing.extractor import PDFExtractor
from ai_engine.duplicate_detection.detector import DuplicateDetector, find_duplicate_pairs, text_similarity
from ai_engine.pipelines.paper_ingest import PaperIngestWorkflow
from ai_engine.question_extraction.splitter import QuestionSplitter

GAUSS = "State Gauss law and find the electric flux through a closed gaussian surface."


def test_syllabus_loads_and_covers_required_subjects():
    syllabus = load_syllabus()
    assert syllabus.classes("CBSE") == [10, 12]
    assert {"Mathematics", "Science"} <= set(syllabus.subjects("CBSE", 10))
    assert {"Physics", "Chemistry", "Mathematics", "Biology"} <= set(syllabus.subjects("CBSE", 12))
    assert "draft" in syllabus.meta["drafted_by"].lower()
    assert syllabus.has("CBSE", 12, "Physics", "Nuclei") and not syllabus.has("CBSE", 12, "Physics", "Nope")
    assert all(len(t.keywords) >= 10 for t in syllabus.topics("CBSE", 12, "Biology"))


def test_syllabus_validation_rejects_empty_topics_and_keywords():
    doc = copy.deepcopy(load_syllabus().doc)
    chapters = doc["boards"]["CBSE"]["12"]["Physics"]
    chapters["Nuclei"] = {}
    with pytest.raises(SyllabusError):
        Syllabus(doc)
    doc = copy.deepcopy(load_syllabus().doc)
    first = next(iter(doc["boards"]["CBSE"]["12"]["Physics"].values()))
    next(iter(first.values()))["keywords"] = ["ok", " "]
    with pytest.raises(SyllabusError):
        Syllabus(doc)


def test_trained_model_predicts_valid_chapter_with_confidence():
    result = SyllabusClassifier().classify(GAUSS, subject_hint="Physics", class_hint=12)
    assert result.method == "model"
    assert result.chapter == "Electric Charges and Fields" and result.topic == "Gauss's Law"
    assert 0.6 <= result.confidence <= 1.0 and not result.needs_review and result.accepted
    assert result.class_level == 12


def test_keyword_fallback_without_artifact_has_capped_confidence(tmp_path):
    fallback = SyllabusClassifier(artifact_dir=tmp_path)
    result = fallback.classify(GAUSS, subject_hint="Physics")
    assert result.method == "keyword" and result.chapter == "Electric Charges and Fields"
    assert result.confidence <= classifier_module.FALLBACK_MAX_CONFIDENCE
    assert result.needs_review  # below the default 0.6 threshold


def test_unknown_subject_or_gibberish_returns_hints_for_review():
    c = SyllabusClassifier()
    unknown = c.classify("What is a democracy?", subject_hint="Civics", chapter_hint="Ch X", topic_hint="T")
    assert (unknown.chapter, unknown.topic, unknown.method) == ("Ch X", "T", "hint")
    assert unknown.needs_review and unknown.confidence == 0.0 and not unknown.accepted
    assert c.classify("", subject_hint="Physics").method == "hint"


def test_review_threshold_is_configurable():
    strict = SyllabusClassifier(review_threshold=1.01)
    assert strict.classify(GAUSS, subject_hint="Physics").needs_review


def test_prediction_with_unknown_label_is_rejected(monkeypatch):
    c = SyllabusClassifier()
    monkeypatch.setattr(c, "_predict", lambda *a, **k: (12, "Physics", "Made Up Chapter", "Made Up", 0.99, 0.99, "model"))
    result = c.classify(GAUSS, subject_hint="Physics", chapter_hint="Optics", topic_hint="Lenses")
    assert (result.chapter, result.topic, result.method) == ("Optics", "Lenses", "hint")


def test_mathematics_without_class_picks_a_real_class():
    result = SyllabusClassifier().classify("Find the sum of first 20 terms of the AP 3, 7, 11", subject_hint="Mathematics")
    assert result.class_level == 10 and result.chapter == "Arithmetic Progressions"


def test_training_is_deterministic_and_reports_heldout_metrics():
    entries = load_syllabus().topics("CBSE", 12, "Chemistry")
    _, m1 = train_subject(entries, seed=7, n_per_topic=20)
    bundle, m2 = train_subject(entries, seed=7, n_per_topic=20)
    assert m1 == m2 and m1["n_test"] > 0 and 0.0 < m1["topic_acc"] <= 1.0
    assert len(bundle["labels"]) == len(entries)


# ---- per-page OCR -------------------------------------------------------------------------------
def _pdf_bytes(page_texts: list[str]) -> bytes:
    import pymupdf

    doc = pymupdf.open()
    for text in page_texts:
        page = doc.new_page()
        if text:
            page.insert_text((72, 72), text)
    data = doc.tobytes()
    doc.close()
    return data


@pytest.fixture
def no_engines(monkeypatch):
    monkeypatch.delenv("ACADEMIA_ENABLE_PADDLEOCR", raising=False)
    monkeypatch.setattr(extractor_module, "_tesseract_ocr", lambda png: None)
    monkeypatch.setattr(extractor_module, "_gemini_ocr", lambda png, key=None: None)


DIGITAL = "1. State Ohm's law and write its mathematical form. (2 marks)"


def test_mixed_pdf_ocrs_only_the_sparse_page_and_keeps_order(monkeypatch, no_engines):
    monkeypatch.setattr(
        extractor_module, "_tesseract_ocr", lambda png: "2. Define electric potential at a point. (1 mark)"
    )
    result = PDFExtractor().extract_document(_pdf_bytes([DIGITAL, "", DIGITAL]))
    assert result["methods"] == ["digital", "ocr", "digital"]
    assert result["pages"][1].startswith("2. Define electric potential")
    assert "Ohm" in result["pages"][0] and "Ohm" in result["pages"][2]
    assert result["empty_pages"] == []


def test_gemini_used_only_when_local_ocr_missing(monkeypatch, no_engines):
    monkeypatch.setattr(extractor_module, "_gemini_ocr", lambda png, key=None: "3. Gemini transcribed this question text here.")
    assert PDFExtractor().extract_document(_pdf_bytes(["", DIGITAL]))["methods"] == ["gemini", "digital"]


def test_unreadable_page_is_recorded_not_fatal(no_engines):
    result = PDFExtractor().extract_document(_pdf_bytes([DIGITAL, ""]))
    assert result["methods"] == ["digital", "empty"] and result["empty_pages"] == [1]


def test_ocr_can_be_disabled(monkeypatch, no_engines):
    monkeypatch.setattr(extractor_module, "_tesseract_ocr", lambda png: pytest.fail("OCR must not run"))
    result = PDFExtractor(enable_ocr_fallback=False).extract_document(_pdf_bytes([""]))
    assert result["methods"] == ["digital"]


def test_png_upload_goes_through_ocr_then_splitter(monkeypatch, no_engines):
    import pymupdf

    pix = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 80, 80), False)
    pix.set_rect(pix.irect, (255, 255, 255))
    monkeypatch.setattr(extractor_module, "_tesseract_ocr", lambda png: "1. State Faraday's law of induction. [2]")
    result = PDFExtractor().extract_document(pix.tobytes("png"), "png")
    assert result["methods"] == ["ocr"]
    questions = QuestionSplitter(use_llm_fallback=False).split_questions(result["pages"])
    assert questions[0]["text"] == "State Faraday's law of induction." and questions[0]["marks"] == "2"


def test_splitter_reports_source_page():
    pages = ["1. State Ohm's law. (2 marks)", "no questions on this page", "2. Define resistivity. (1 mark)"]
    questions = QuestionSplitter(use_llm_fallback=False).split_questions(pages)
    assert [q["source_page"] for q in questions] == [1, 3]


# ---- pipeline metadata + shared duplicate helper -------------------------------------------------
class _FakeExtractor:
    def extract_with_fallback(self, path):
        return {"pages": ["1. " + GAUSS + " (3 marks)"], "reason": "digital extraction"}


def test_pipeline_uses_paper_metadata_not_hardcoded_defaults():
    workflow = PaperIngestWorkflow(extractor=_FakeExtractor(), splitter=QuestionSplitter(use_llm_fallback=False))
    meta = {"board": "CBSE", "class_level": 12, "subject": "Physics", "chapter": "Optics", "topic": "Lenses",
            "year": "2023", "resource_type": "Sample Paper"}
    q = workflow.extract_questions("x.pdf", metadata=meta)[0]
    assert q["class_level"] == 12 and q["year"] == "2023" and q["resource_type"] == "Sample Paper"
    assert q["subject"] == "Physics" and q["chapter"] == "Electric Charges and Fields"  # confident prediction
    meta2 = {**meta, "subject": "Civics"}
    q2 = workflow.extract_questions("x.pdf", metadata=meta2)[0]
    assert q2["chapter"] == "Optics" and q2["topic"] == "Lenses"  # no usable prediction keeps paper values


def test_duplicate_pairs_cover_new_vs_new_and_new_vs_existing_once():
    new = [("n1", "State Ohm's law for a conductor."), ("n2", "State Ohm law for a conductor"), ("n3", "Draw the human heart.")]
    existing = [("e1", "State Ohm's law for a conductor.")]
    pairs = find_duplicate_pairs(new, existing, text_similarity, 0.72)
    keys = {frozenset((p.source_id, p.candidate_id)) for p in pairs}
    assert keys == {frozenset(("n1", "n2")), frozenset(("e1", "n1")), frozenset(("e1", "n2"))}
    assert len(pairs) == 3
    again = find_duplicate_pairs(new, existing, text_similarity, 0.72, skip_pairs=[("n2", "n1"), ("e1", "n1")])
    assert [frozenset((p.source_id, p.candidate_id)) for p in again] == [frozenset(("e1", "n2"))]


def test_embedding_detector_find_pairs():
    detector = DuplicateDetector(threshold=0.9)
    pairs = detector.find_pairs([("a", [1.0, 0.0]), ("b", [0.99, 0.01]), ("c", [0.0, 1.0])], [])
    assert [(p.source_id, p.candidate_id) for p in pairs] == [("a", "b")]
