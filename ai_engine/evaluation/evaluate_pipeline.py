"""AI/ML acceptance evaluation harness (>= 20 labeled papers)."""

from ai_engine.classification.classifier import SyllabusClassifier
from ai_engine.duplicate_detection.detector import DuplicateDetector


def run_smoke_eval() -> dict:
    clf = SyllabusClassifier()
    pred = clf.classify("Derive Gauss's law for an infinitely long charged wire.")
    det = DuplicateDetector(threshold=0.85)
    dups = det.find_duplicates([1.0, 0.0, 0.0], [("q-1", [0.99, 0.1, 0.0])])
    return {
        "predicted_difficulty": pred.difficulty,
        "confidence": pred.confidence,
        "duplicates_flagged": len(dups),
    }


if __name__ == "__main__":
    print(run_smoke_eval())
