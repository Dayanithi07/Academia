"""Offline evaluation protocol for the recommender (F-9). SYNTHETIC students only.

Protocol: every simulated student has known weak topics. Their attempts are split into history
(first part) and future (rest). The recommender sees only the history and ranks the questions the
student has not attempted yet. We then ask: do the top-k recommended questions sit on the topics
the student actually gets wrong in the future?

  precision@k  share of the top-k questions whose topic is a future-weak topic
  recall@k     share of the student's future-weak topics touched by the top-k
  coverage     share of the topic catalogue recommended to at least one student (top-k)

Methods: cold (no history, syllabus ranking), warm (history -> weak topics), and two baselines,
random and most-popular (questions attempted most by all students' histories).
"""

from __future__ import annotations

import random
from collections import Counter

from ai_engine.evaluation.metrics import precision_recall_at_k
from ai_engine.recommendations.recommender import Recommender

N_TOPICS, Q_PER_TOPIC, N_WEAK = 12, 6, 3
HIST_ATTEMPTS, FUTURE_ATTEMPTS = 36, 36
P_CORRECT_WEAK, P_CORRECT_STRONG = 0.30, 0.85


def make_catalogue(n_topics: int = N_TOPICS, per_topic: int = Q_PER_TOPIC) -> tuple[list[str], dict[str, list[str]], dict[str, str]]:
    qids, syllabus, topic_of = [], {}, {}
    for t in range(n_topics):
        for k in range(per_topic):
            qid = f"q{t:02d}_{k}"
            qids.append(qid)
            syllabus[qid] = [f"topic_{t:02d}"]
            topic_of[qid] = f"topic_{t:02d}"
    return qids, syllabus, topic_of


def simulate_students(n: int, seed: int, qids: list[str], topic_of: dict[str, str]) -> list[dict]:
    rng = random.Random(seed)
    topics = sorted(set(topic_of.values()))
    students = []
    for s in range(n):
        weak = set(rng.sample(topics, N_WEAK))
        order = qids[:]
        rng.shuffle(order)
        attempts = []
        for qid in (order * 2)[: HIST_ATTEMPTS + FUTURE_ATTEMPTS]:
            p = P_CORRECT_WEAK if topic_of[qid] in weak else P_CORRECT_STRONG
            attempts.append((qid, rng.random() < p))
        history, future = attempts[:HIST_ATTEMPTS], attempts[HIST_ATTEMPTS:]
        errs, tot = Counter(), Counter()
        for qid, ok in future:
            tot[topic_of[qid]] += 1
            errs[topic_of[qid]] += (not ok)
        relevant = {t for t in tot if tot[t] >= 2 and errs[t] / tot[t] > 0.5}
        students.append({"id": f"s{s}", "weak_truth": sorted(weak), "history": history, "relevant": relevant})
    return students


def _interactions(history: list[tuple[str, bool]]) -> dict[str, dict]:
    stats: dict[str, dict] = {}
    for qid, ok in history:
        d = stats.setdefault(qid, {"attempts": 0, "correct": 0})
        d["attempts"] += 1
        d["correct"] += int(ok)
    return stats


def evaluate_recommender(n_students: int = 200, seed: int = 7, ks: tuple[int, ...] = (6, 12)) -> dict:
    qids, syllabus, topic_of = make_catalogue()
    students = simulate_students(n_students, seed, qids, topic_of)
    rec = Recommender(syllabus_db=syllabus)
    popularity = Counter(qid for s in students for qid, _ in s["history"])
    all_topics = sorted(set(topic_of.values()))
    rng = random.Random(seed + 1)

    totals = {m: {k: [0.0, 0.0] for k in ks} for m in ("cold", "warm", "random", "popular")}
    covered = {m: set() for m in totals}
    scored = 0
    for s in students:
        if not s["relevant"]:
            continue
        scored += 1
        seen = {qid for qid, _ in s["history"]}
        pool = [q for q in qids if q not in seen]
        # The warm ranker only reads stats of the questions it is given, so rank the WHOLE
        # catalogue (history included) and then drop what the student has already attempted.
        cold_all, _ = rec.cold_start_rank(qids, all_topics)
        warm_all, _ = rec.warm_start_rank(qids, _interactions(s["history"]), syllabus, cold_all)
        cold_ids = [q for q in cold_all if q not in seen]
        warm_ids = [q for q in warm_all if q not in seen]
        shuffled = pool[:]
        rng.shuffle(shuffled)
        popular = sorted(pool, key=lambda q: (-popularity[q], q))
        for name, ranked in (("cold", cold_ids), ("warm", warm_ids), ("random", shuffled), ("popular", popular)):
            topics = [topic_of[q] for q in ranked]
            for k in ks:
                p, r = precision_recall_at_k(topics, s["relevant"], k)
                totals[name][k][0] += p
                totals[name][k][1] += r
            covered[name].update(topics[: max(ks)])
    table = []
    for name, per_k in totals.items():
        row = {"method": name, "coverage": round(len(covered[name]) / len(all_topics), 3)}
        for k, (p, r) in per_k.items():
            row[f"precision@{k}"] = round(p / scored, 3) if scored else 0.0
            row[f"recall@{k}"] = round(r / scored, 3) if scored else 0.0
        table.append(row)
    return {
        "synthetic": True,
        "students": n_students,
        "scored_students": scored,
        "assumptions": {
            "topics": N_TOPICS, "questions_per_topic": Q_PER_TOPIC, "weak_topics_per_student": N_WEAK,
            "p_correct_weak": P_CORRECT_WEAK, "p_correct_strong": P_CORRECT_STRONG,
            "history_attempts": HIST_ATTEMPTS, "future_attempts": FUTURE_ATTEMPTS,
        },
        "table": table,
        "needed_for_learned_model": [
            "Per-student, per-question attempt logs with correctness, timestamp and time taken (exam_attempts.answers + question_scores already hold most of it).",
            "At least a few hundred students with >= 30 graded answers each, across >= 2 terms, so a time-based train/test split is possible.",
            "A stable topic/chapter label on every question (needs the trained classifier to be accepted first).",
            "Evidence that recommendations change behaviour: log impressions and clicks, then A/B against the syllabus baseline.",
        ],
    }
