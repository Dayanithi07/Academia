"""Syllabus data loader with validation.

The JSON file is a DRAFT written by the assistant and must be checked against the
official CBSE syllabus by the owner (see ``_meta`` in the file).
"""

from __future__ import annotations

import copy
import json
import threading
from dataclasses import dataclass
from pathlib import Path

DEFAULT_SYLLABUS_PATH = Path(__file__).resolve().parents[1] / "data" / "syllabus_cbse.json"

_SUBJECT_ALIASES = {"maths": "Mathematics", "math": "Mathematics", "bio": "Biology", "phy": "Physics", "chem": "Chemistry"}
_lock = threading.Lock()
_cache: dict[str, "Syllabus"] = {}


class SyllabusError(ValueError):
    """The syllabus file is missing or does not match the expected shape."""


@dataclass(frozen=True)
class TopicEntry:
    chapter: str
    topic: str
    description: str
    keywords: tuple[str, ...]


def validate_syllabus(doc: dict) -> None:
    """Every board/class/subject needs chapters; every chapter topics; every topic keywords."""
    boards = doc.get("boards")
    if not isinstance(boards, dict) or not boards:
        raise SyllabusError("syllabus has no boards")
    for board, classes in boards.items():
        if not isinstance(classes, dict) or not classes:
            raise SyllabusError(f"{board}: no classes")
        for cls, subjects in classes.items():
            if not str(cls).isdigit() or not isinstance(subjects, dict) or not subjects:
                raise SyllabusError(f"{board}/{cls}: invalid class or no subjects")
            for subject, chapters in subjects.items():
                if not isinstance(chapters, dict) or not chapters:
                    raise SyllabusError(f"{board}/{cls}/{subject}: no chapters")
                for chapter, topics in chapters.items():
                    path = f"{board}/{cls}/{subject}/{chapter}"
                    if not isinstance(topics, dict) or not topics:
                        raise SyllabusError(f"{path}: chapter has no topics")
                    for topic, body in topics.items():
                        keywords = body.get("keywords") if isinstance(body, dict) else None
                        if not keywords or any(not str(k).strip() for k in keywords):
                            raise SyllabusError(f"{path}/{topic}: empty keywords")
                        if not str(body.get("description", "")).strip():
                            raise SyllabusError(f"{path}/{topic}: missing description")


class Syllabus:
    def __init__(self, doc: dict) -> None:
        validate_syllabus(doc)
        self.doc = doc
        self.meta = doc.get("_meta", {})
        self._boards: dict = doc["boards"]

    def boards(self) -> list[str]:
        return list(self._boards)

    def classes(self, board: str) -> list[int]:
        return sorted(int(c) for c in self._boards.get(board, {}))

    def subjects(self, board: str, class_level: int) -> list[str]:
        return list(self._boards.get(board, {}).get(str(class_level), {}))

    def classes_for_subject(self, board: str, subject: str) -> list[int]:
        return [c for c in self.classes(board) if subject in self.subjects(board, c)]

    def canonical_subject(self, board: str, subject: str) -> str | None:
        """Case-insensitive subject lookup (with a few short aliases)."""
        wanted = _SUBJECT_ALIASES.get(subject.strip().lower(), subject).strip().lower()
        for cls in self._boards.get(board, {}).values():
            for name in cls:
                if name.lower() == wanted:
                    return name
        return None

    def topics(self, board: str, class_level: int, subject: str) -> list[TopicEntry]:
        chapters = self._boards.get(board, {}).get(str(class_level), {}).get(subject, {})
        return [
            TopicEntry(chapter, topic, body["description"], tuple(body["keywords"]))
            for chapter, topics in chapters.items()
            for topic, body in topics.items()
        ]

    def has(
        self, board: str, class_level: int, subject: str, chapter: str | None = None, topic: str | None = None
    ) -> bool:
        chapters = self._boards.get(board, {}).get(str(class_level), {}).get(subject)
        if chapters is None:
            return False
        if chapter is None:
            return True
        if chapter not in chapters:
            return False
        return topic is None or topic in chapters[chapter]

    def outline(self) -> dict:
        """Public tree (no keywords): board -> class -> subject -> chapter -> [topics]."""
        return {
            "meta": {k: self.meta[k] for k in ("version", "drafted_by", "warning") if k in self.meta},
            "boards": {
                board: {
                    cls: {
                        subject: {chapter: list(topics) for chapter, topics in chapters.items()}
                        for subject, chapters in subjects.items()
                    }
                    for cls, subjects in classes.items()
                }
                for board, classes in self._boards.items()
            },
        }

    def merge_custom_entries(self, entries: list[dict]) -> "Syllabus":
        """Return a new Syllabus merging school-framed chapters, topics, and keywords."""
        if not entries:
            return self
        doc = copy.deepcopy(self.doc)
        boards = doc.setdefault("boards", {})
        for item in entries:
            board = str(item.get("board") or "CBSE").strip() or "CBSE"
            cls = str(item.get("class_level") or 12)
            subject = str(item.get("subject") or "").strip()
            chapter = str(item.get("chapter") or "").strip()
            topic = str(item.get("topic") or "").strip()
            if not (subject and chapter and topic):
                continue
            raw_kws = [str(k).strip() for k in (item.get("keywords") or []) if str(k).strip()]
            if not raw_kws:
                raw_kws = [topic]
            desc = str(item.get("description") or "").strip() or f"{chapter}: {topic}"
            topics_map = (
                boards.setdefault(board, {})
                .setdefault(cls, {})
                .setdefault(subject, {})
                .setdefault(chapter, {})
            )
            topics_map[topic] = {"description": desc, "keywords": raw_kws}
        return Syllabus(doc)


def load_syllabus(path: str | Path | None = None) -> Syllabus:
    """Load, validate and cache the syllabus file."""
    key = str(path or DEFAULT_SYLLABUS_PATH)
    with _lock:
        if key not in _cache:
            try:
                doc = json.loads(Path(key).read_text(encoding="utf-8"))
            except (OSError, ValueError) as exc:
                raise SyllabusError(f"cannot read syllabus {key}: {exc}") from exc
            _cache[key] = Syllabus(doc)
        return _cache[key]
