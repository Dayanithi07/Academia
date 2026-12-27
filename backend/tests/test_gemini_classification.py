import json

from app.core.config import settings
from app.services import classification as clf
from app.services import gemini_classification as gc
from ai_engine.classification.syllabus import load_syllabus


def _first_entry(sil):
    sub = sil.canonical_subject("CBSE", "Physics")
    e = sil.topics("CBSE", 12, sub)[0]
    return e.chapter, e.topic


def test_batches_validate_and_cap(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "k" * 40)
    sil = load_syllabus()
    ch, tp = _first_entry(sil)
    calls = []

    def fake(prompt):
        calls.append(prompt)
        return json.dumps([
            {"i": 0, "chapter": ch, "topic": tp, "confidence": 0.99},
            {"i": 1, "chapter": "Invented", "topic": "Nope", "confidence": 0.9},
            {"i": 99, "chapter": ch, "topic": tp, "confidence": 0.9},
        ])

    out = gc.classify_batch_with_gemini(
        [(0, "q a"), (1, "q b"), (2, "q c")], board="CBSE", class_level=12, subject="Physics",
        syllabus=sil, batch_size=2, call=fake,
    )
    assert len(calls) == 2  # 3 questions, batch size 2
    assert out == {0: (ch, tp, gc.CONFIDENCE_CAP)}  # invalid and foreign indexes dropped, confidence capped


def test_failed_batch_leaves_questions_unplaced(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "k" * 40)

    def boom(prompt):
        raise RuntimeError("quota")

    assert gc.classify_batch_with_gemini(
        [(0, "x")], board="CBSE", class_level=12, subject="Physics", syllabus=load_syllabus(), call=boom,
    ) == {}


def test_no_key_means_no_call(monkeypatch):
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    assert gc.classify_batch_with_gemini(
        [(0, "x")], board="CBSE", class_level=12, subject="Physics", syllabus=load_syllabus(),
    ) == {}


def test_place_questions_sends_only_unplaced(monkeypatch):
    sil = load_syllabus()
    ch, tp = _first_entry(sil)
    seen = {}

    def fake_place(stem, **kw):
        if stem == "good":
            return clf.Placement("Ch", "Tp", 0.9, True, "model")
        return clf.Placement("Form", "FormTopic", 0.7, False, "hint")

    def fake_batch(items, **kw):
        seen["items"] = items
        return {items[0][0]: (ch, tp, 0.7)}

    monkeypatch.setattr(clf, "place_question", fake_place)
    monkeypatch.setattr(gc, "classify_batch_with_gemini", fake_batch)
    rows = [{"stem": "good", "confidence": 0.9}, {"stem": "odd", "confidence": 0.8}]
    # a low-confidence model result (not accepted) must also be re-checked by Gemini
    orig = fake_place
    monkeypatch.setattr(clf, "place_question", lambda stem, **kw: clf.Placement("Form", "FormTopic", 0.4, False, "model") if stem == "odd" else orig(stem, **kw))
    out = clf.place_questions(rows, board="CBSE", class_level=12, subject="Physics",
                              form_chapter="Form", form_topic="FormTopic", syllabus=sil)
    assert seen["items"] == [(1, "odd")]
    assert out[0].method == "model" and out[1].method == "gemini" and out[1].chapter == ch


def test_second_key_is_used_when_first_fails(monkeypatch):
    from app.services import gemini_client

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "a" * 40)
    monkeypatch.setattr(settings, "GEMINI_API_KEY_FALLBACK", "b" * 40)
    assert gemini_client.gemini_keys() == ["a" * 40, "b" * 40]
    monkeypatch.setattr(settings, "GEMINI_API_KEY_FALLBACK", "a" * 40)
    assert gemini_client.gemini_keys() == ["a" * 40]  # duplicate not retried
    monkeypatch.setattr(settings, "GEMINI_API_KEY", "")
    monkeypatch.setattr(settings, "GEMINI_API_KEY_FALLBACK", "b" * 40)
    assert gemini_client.gemini_available()  # backup alone is enough
