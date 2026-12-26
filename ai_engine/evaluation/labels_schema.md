# Labelled paper format

One JSON file per paper, validated by `labelled_paper.schema.json` (and by `labelled.validate_paper`,
which the scripts call, so no extra dependency is needed).

```json
{
  "paper_id": "cbse12_physics_2023_set1",
  "board": "CBSE",
  "class_level": 12,
  "subject": "Physics",
  "pdf": "cbse12_physics_2023_set1.pdf",
  "questions": [
    {"number": "1", "text": "State Gauss's law.", "marks": 2,
     "chapter": "Electrostatics", "topic": "Gauss's law", "difficulty": "Easy"}
  ],
  "duplicate_pairs": [[0, 7, "reworded"], [2, 3, "different"]]
}
```

Rules for the labeller:

* `questions` lists every question in paper order, exactly as a student sees it. The text is the
  question stem without the number or the marks tag. Sub-parts stay inside their parent question.
* `marks` is the integer printed on the paper. `difficulty` is Easy, Medium or Hard.
* `chapter` and `topic` use the names in the school's syllabus, spelled consistently across papers.
* `pdf` (path relative to the JSON file) or `pages` (text per page) is the extraction input.
  Use the real PDF for the acceptance run so OCR/text-layer problems are measured.
* `duplicate_pairs` are indexes into `questions` of the SAME paper plus a kind:
  `same` (identical wording), `reworded` (same question, different wording or numbers of no
  consequence) and `different`. Label a balanced set: at least as many `different` pairs as
  duplicate pairs, including hard negatives (same topic, different ask).
* Add `"synthetic": true` ONLY to generated fixtures. Real papers must not carry it.

Acceptance needs at least 20 papers across boards/classes/subjects, each labelled by a teacher and
spot-checked by a second person.
