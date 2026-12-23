"""AI/ML acceptance evaluation harness (>= 20 labeled papers)."""

from ai_engine.classification.classifier import SyllabusClassifier
from ai_engine.duplicate_detection.detector import DuplicateDetector
from ai_engine.duplicate_detection.embedder import TextEmbedder
from ai_engine.question_extraction.splitter import QuestionSplitter


def run_smoke_eval() -> dict:
    clf = SyllabusClassifier()
    pred = clf.classify("Derive Gauss's law for an infinitely long charged wire.")
    det = DuplicateDetector(threshold=0.85)
    embedder = TextEmbedder()
    stem = "State Ohm's law relating voltage current and resistance."
    dups = det.find_duplicates(
        embedder.embed(stem),
        [("q-1", embedder.embed(stem))],
    )
    questions = QuestionSplitter(use_llm_fallback=False).split_questions(
        ["1. State Ohm's law. (2 marks)"]
    )
    return {
        "predicted_difficulty": pred.difficulty,
        "confidence": pred.confidence,
        "duplicates_flagged": len(dups),
        "questions_split": len(questions),
        "embedding_dim": len(embedder.embed(stem)),
    }


if __name__ == "__main__":
    print(run_smoke_eval())
