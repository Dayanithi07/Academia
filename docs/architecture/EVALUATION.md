# AI evaluation: how to measure, and how to accept (P2-1, P2-2, F-9)

Code: `ai_engine/evaluation/`. Unit tests: `python -m pytest ai_engine/evaluation -q`.

> **Every number in the "Synthetic smoke run" section below comes from generated fixtures. They prove
> the harness runs and the arithmetic is right. They are NOT the acceptance result.** The report prints
> `SYNTHETIC DATA - NOT THE ACCEPTANCE RESULT` whenever any paper is synthetic.

## What is measured and the targets

| Area | Script | Metric | Target |
|---|---|---|---|
| Question separation | `evaluate_extraction.py` | precision, recall, F1 of questions found (text-matched one-to-one), marks accuracy on matched questions | F1 >= 85% and marks >= 85% |
| Classification | `evaluate_classification.py` | subject, chapter, topic accuracy; accuracy per confidence bucket; expected calibration error; how many wrong predictions `needs_review` catches | subject and chapter >= 80% |
| Duplicates | `evaluate_duplicates.py` | precision, recall, F1 for thresholds 0.30-0.99; per-kind similarity ranges; recommended threshold | precision >= 90% at the chosen threshold, report recall |
| Recommender | `evaluate_recommender.py` | precision@k, recall@k, coverage vs random and most-popular baselines (simulated students) | warm beats both baselines; real-data check below |

Extraction runs the project's rule-based parser (`backend/app/services/extraction.parse_with_rules`) over
the paper text. The Gemini path needs a network and a key and is not deterministic, so it is excluded
from the offline acceptance run; evaluate it separately by supplying the Gemini output as `pages`.
`--splitter` also scores `ai_engine`'s `QuestionSplitter`.

Classification is run WITHOUT the true subject as a hint by default; with the hint the old classifier
only echoed it back. Use `--use-hints` to mimic the upload form (subject chosen by the teacher).

## Labelled data format

See `ai_engine/evaluation/labels_schema.md` and `labelled_paper.schema.json`. One JSON per paper:
`paper_id, board, class_level, subject, questions[{number,text,marks,chapter,topic,difficulty}],
duplicate_pairs[[i,j,kind]]` (kind: same | reworded | different) plus `pdf` or `pages` as the input.

## Real acceptance procedure (needs the owner)

1. Collect at least 20 real exam papers across CBSE and ICSE, classes 10 and 12, at least 4 subjects,
   including some with scans, tables and two-column layouts. Teachers must be allowed to use them.
2. A teacher labels each paper in the format above (a second person spot-checks 20%). Label duplicate
   pairs deliberately: both duplicate kinds and hard negatives (same topic, different ask).
   Use the real PDF in `pdf` so the text layer and OCR problems are measured.
3. Freeze a held-out set. Do not tune the classifier on the papers used for the acceptance report.
4. Run:

   ```bash
   python -m ai_engine.evaluation.run_all --papers path/to/labelled --out reports/accept-YYYYMMDD
   ```

   `report.md` and `report.json` are written. `acceptance_ready` is true only when no paper is synthetic
   and there are >= 20 papers.
5. Accept when the extraction and classification rows say "yes" and the duplicate threshold chosen in
   the report is written into configuration (`DuplicateDetector(threshold=...)`). If a target is missed,
   read the per-paper table and the top chapter confusions, fix, and re-run on a fresh held-out set.
6. Record the report in the release notes. Re-run after any change to the extractor, classifier, embedder
   or syllabus data.

`run_all.py` options: `--synthetic` (generate fixtures), `--use-hints`, `--splitter`, `--no-recommender`.
`python -m ai_engine.evaluation.synthetic <dir>` writes the synthetic fixtures to inspect them.
`evaluate_pipeline.py` (the original smoke test) still works unchanged.

## Synthetic smoke run (NOT acceptance)

20 deterministic `synthetic_*` papers (about 177 questions, 147 labelled pairs), run on 2026-12-25 with the
classifier and detector as they were in the working tree:

* Extraction (rules): precision 93.9%, recall 87.6%, F1 90.6%, marks accuracy 100%. About 8% of
  synthetic questions were deliberately rendered without a number, so recall is below 100%.
* Classification: subject 35.6%, chapter 10.2%, topic 5.7%. This is expected and meaningless: the synthetic
  chapter and topic names are not the project's syllabus names. It only proves the code path, the calibration
  table and the `needs_review` check run (the flag marked 153 of 177 for review and caught 86% of the wrong ones).
* Duplicates (hash embedder): recommended threshold 0.55 (precision 97%, recall 92%); the current default 0.85
  would have recall 55% on this synthetic set. Reworded pairs in real papers will behave differently, so do
  not change the threshold from this run.

## Recommender (F-9): protocol, finding, and what real data is needed

Protocol (`evaluate_recommender.py`): simulated students with known weak topics answer 72 questions; the first
36 are history, the rest the future. The recommender sees only the history and ranks the questions the student has
not attempted. Precision@k = share of the top-k questions on a topic the student later gets wrong; recall@k =
share of those weak topics the top-k touches. Compared with `cold` (syllabus ranking, no history), `random`
and `popular`.

Synthetic result (200 students, 12 topics, k = 6): warm precision 0.37 and recall 0.63 against random 0.19 /
0.44 and popular 0.21 / 0.51; cold equals random, as it should with no information. Synthetic only.

Finding about the code: `Recommender.warm_start_rank` only reads interaction stats of the questions it is
given. If the caller passes only unattempted questions (a natural thing to do), history is ignored and it scores
no better than random (measured: precision 0.19). The evaluation, and any real integration, must rank the
whole catalogue and then drop attempted questions.

Before training a learned model you need:

1. Attempt logs per student and question: correctness, timestamp, time taken (`exam_attempts.answers`,
   `question_scores` already hold most of it; practice-test data is better than formal exams).
2. Several hundred students with at least 30 graded answers each across two or more terms, so a time-based
   split is possible (train on earlier terms, test on the last one).
3. Stable chapter and topic labels on every question (depends on the classifier passing acceptance).
4. Impression and click logging, so a real A/B test against the syllabus baseline is possible.

Until then keep the rule-based recommender; a model trained on simulated students would only learn the simulator.
