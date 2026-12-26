"""Train the syllabus classifier from syllabus text only (no real question data needed).

    python -m ai_engine.classification.train [--seed 42] [--out ai_engine/models]

Synthetic short "question-like" sentences are generated from each topic's keywords, name,
chapter and description. The held-out accuracy printed here is measured on synthetic text
built from keywords the model never saw. It is NOT the real acceptance accuracy: that needs
labelled real exam papers.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
from pathlib import Path

from ai_engine.classification.classifier import ARTIFACT_NAME, DEFAULT_ARTIFACT_DIR, model_key
from ai_engine.classification.syllabus import DEFAULT_SYLLABUS_PATH, Syllabus, TopicEntry, load_syllabus

TEMPLATES = (
    "State {a}.", "Define {a}.", "What is meant by {a}?", "Explain {a} with an example.",
    "Write a short note on {a}.", "Derive an expression related to {a}.",
    "Differentiate between {a} and {b}.", "Solve the problem using {a} and {b}.",
    "{a} {b} {c}", "{a}, {b}", "Numerical problem on {a}: find the value.",
    "Prove the result about {a} and {b}.", "Give reasons: {a} depends on {b}.",
    "Explain the role of {a} and {b} in {c}.", "Draw a neat labelled diagram showing {a}.",
    "A question based on {a} and {b} for {c}.", "Find the {a} when {b} is given.",
    "Why is {a} important? Relate it to {b}.", "Calculate using {a}.", "{a} problem. {b}.",
)


def _sample(rng: random.Random, pool: list[str]) -> str:
    template = rng.choice(TEMPLATES)
    return template.format(a=rng.choice(pool), b=rng.choice(pool), c=rng.choice(pool))


def synth_texts(entry: TopicEntry, keywords: list[str], rng: random.Random, n: int, with_names: bool) -> list[str]:
    pool = list(keywords)
    texts = [_sample(rng, pool) for _ in range(n)]
    if with_names:
        texts += [
            entry.topic, entry.chapter, entry.description,
            f"Questions on {entry.topic} from the chapter {entry.chapter}.",
            f"{entry.chapter}: {rng.choice(pool)}",
        ]
        texts += [f"{rng.choice(pool)} {entry.topic.lower()}" for _ in range(max(2, n // 10))]
    return texts


def split_keywords(entry: TopicEntry, rng: random.Random) -> tuple[list[str], list[str]]:
    """Hold out ~20% of keywords (min 2) for the evaluation set."""
    kws = list(entry.keywords)
    rng.shuffle(kws)
    k = max(2, round(len(kws) * 0.2))
    return kws[k:], kws[:k]


def _fit(texts: list[str], labels: list[int], seed: int):
    from collections import Counter
    import numpy as np
    from sklearn.calibration import CalibratedClassifierCV
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import FeatureUnion
    from sklearn.svm import LinearSVC

    vectorizer = FeatureUnion(
        [
            ("word", TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, dtype=np.float32, max_features=12000)),
            ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True, dtype=np.float32, max_features=12000)),
        ]
    )
    matrix = vectorizer.fit_transform(texts)
    min_count = min(Counter(labels).values()) if labels else 0
    if min_count >= 3 and len(set(labels)) >= 2:
        base = LinearSVC(C=1.0, class_weight="balanced", random_state=seed)
        clf = CalibratedClassifierCV(base, cv=3, method="sigmoid")
        clf.fit(matrix, labels)
        return vectorizer, clf
    clf = LogisticRegression(C=10.0, max_iter=500, random_state=seed)
    clf.fit(matrix, labels)
    clf.coef_ = clf.coef_.astype(np.float32)
    clf.intercept_ = clf.intercept_.astype(np.float32)
    return vectorizer, clf


def train_subject(
    entries: list[TopicEntry],
    seed: int,
    n_per_topic: int = 60,
    evaluate: bool = True,
    extra_records: list[tuple[str, str]] | None = None,
):
    """Return (bundle, metrics). metrics holds held-out synthetic accuracies when evaluate=True."""
    rng = random.Random(seed)
    labels = [[e.chapter, e.topic] for e in entries]
    chap_to_idx: dict[str, int] = {}
    for idx, e in enumerate(entries):
        chap_to_idx.setdefault(e.chapter, idx)
    metrics = {"n_test": 0, "topic_acc": 0.0, "chapter_acc": 0.0}
    if evaluate:
        texts, y, test_texts, test_y = [], [], [], []
        for i, entry in enumerate(entries):
            train_kw, held_kw = split_keywords(entry, rng)
            for t in synth_texts(entry, train_kw, rng, n_per_topic, True):
                texts.append(t), y.append(i)
            for t in synth_texts(entry, held_kw, rng, 15, False):
                test_texts.append(t), test_y.append(i)
        vec, clf = _fit(texts, y, seed)
        pred = clf.predict(vec.transform(test_texts))
        metrics["n_test"] = len(test_y)
        metrics["topic_acc"] = sum(int(p == t) for p, t in zip(pred, test_y)) / len(test_y)
        metrics["chapter_acc"] = sum(
            int(entries[p].chapter == entries[t].chapter) for p, t in zip(pred, test_y)
        ) / len(test_y)
    texts, y = [], []
    for i, entry in enumerate(entries):
        for t in synth_texts(entry, list(entry.keywords), rng, n_per_topic, True):
            texts.append(t), y.append(i)
    for chap, q_text in extra_records or []:
        if chap in chap_to_idx:
            texts.append(q_text)
            y.append(chap_to_idx[chap])
    vec, clf = _fit(texts, y, seed)
    return {"vectorizer": vec, "clf": clf, "labels": labels}, metrics


def _load_extra_by_subject(path: Path | None, syllabus: Syllabus) -> dict[tuple[int, str], list[tuple[str, str]]]:
    if path is None or not path.exists():
        return {}
    raw = json.loads(path.read_text(encoding="utf-8"))
    by_subj: dict[tuple[int, str], list[tuple[str, str]]] = {}
    for row in raw:
        cls_lvl = int(row.get("class_level") or 12)
        subj = str(row.get("subject") or "").strip()
        chap = str(row.get("chapter") or "").strip()
        text = str(row.get("text") or "").strip()
        if not (subj and chap and text):
            continue
        if syllabus.has("CBSE", cls_lvl, subj, chap):
            by_subj.setdefault((cls_lvl, subj), []).append((chap, text))
    return by_subj


def train_all(syllabus: Syllabus, seed: int = 42, n_per_topic: int = 60, extra_data: Path | None = None) -> tuple[dict, dict]:
    extra_map = _load_extra_by_subject(extra_data, syllabus)
    models, report = {}, {}
    for board in syllabus.boards():
        for class_level in syllabus.classes(board):
            for subject in syllabus.subjects(board, class_level):
                key = model_key(board, class_level, subject)
                models[key], report[key] = train_subject(
                    syllabus.topics(board, class_level, subject),
                    seed,
                    n_per_topic,
                    extra_records=extra_map.get((class_level, subject)),
                )
    return models, report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", type=Path, default=DEFAULT_ARTIFACT_DIR)
    parser.add_argument("--syllabus", type=Path, default=DEFAULT_SYLLABUS_PATH)
    parser.add_argument("--extra-data", type=Path, default=None)
    args = parser.parse_args(argv)

    import joblib
    import sklearn

    syllabus = load_syllabus(args.syllabus)
    models, report = train_all(syllabus, seed=args.seed, extra_data=args.extra_data)
    args.out.mkdir(parents=True, exist_ok=True)
    target = args.out / ARTIFACT_NAME
    joblib.dump(
        {
            "version": 1,
            "seed": args.seed,
            "sklearn": sklearn.__version__,
            "syllabus_sha1": hashlib.sha1(Path(args.syllabus).read_bytes()).hexdigest(),
            "trained_on": "synthetic text from syllabus keywords (no real questions)",
            "models": models,
        },
        target,
        compress=3,
    )
    total = sum(r["n_test"] for r in report.values())
    weighted = lambda f: sum(r[f] * r["n_test"] for r in report.values()) / total  # noqa: E731
    for key, r in report.items():
        print(f"{key:28s} topic={r['topic_acc']:.3f} chapter={r['chapter_acc']:.3f} n={r['n_test']}")
    print(json.dumps({"overall_topic_acc": round(weighted("topic_acc"), 4),
                      "overall_chapter_acc": round(weighted("chapter_acc"), 4),
                      "artifact_kb": round(target.stat().st_size / 1024, 1)}))
    print("NOTE: synthetic held-out-keyword accuracy only; NOT real acceptance accuracy.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
