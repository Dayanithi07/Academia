"""Idempotent demo data: schools, one user per role, approved MCQs and live exams.

Usage (from the repo root, with the backend venv):
    python scripts/demo_seed.py [--dry-run] [--reset]

The password comes from DEMO_PASSWORD; when unset a random one is generated and
printed once. Refuses to run when ENVIRONMENT=production. No Gemini or R2 calls.
"""

import asyncio
import os
import secrets
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "backend"), str(ROOT)]

SCHOOLS = [
    {"code": "DPA", "name": "Delhi Public Academy", "board": "CBSE", "domain": "dpa-cbse.edu.in"},
    {"code": "SXH", "name": "St. Xavier's High School", "board": "ICSE", "domain": "sxh.edu.in"},
    {"code": "SVVK", "name": "SVVK", "board": "CBSE", "domain": "svvk.edu.in"},
]
# role -> (name, local part) ; SXH uses the accounts referenced in docs/tests.
USERS = {
    "DPA": [("Admin", "Priya Sharma", "admin"), ("HOD", "Anil Kapoor", "hod"),
            ("Teacher", "Neha Gupta", "teacher"), ("Student", "Aarav Mehta", "student")],
    "SXH": [("Admin", "Joseph D'Souza", "admin"), ("HOD", "Meera Nair", "m.nair"),
            ("Teacher", "Rahul Verma", "r.verma"), ("Student", "Anjali Iyer", "a.iyer")],
    "SVVK": [("Admin", "S. Venkat", "admin"), ("HOD", "K. Lakshmi", "hod"),
             ("Teacher", "R. Kumar", "teacher"), ("Student", "V. Karthik", "student")],
}
# (subject, chapter, stem, options, index of the correct option, explanation)
QUESTIONS = [
    ("Physics", "Electrostatics", "What is the SI unit of electric flux?", ["N m^2/C", "N/C", "C/m^2", "V/m^2"], 0, "Flux is field (N/C) times area (m^2)."),
    ("Physics", "Current Electricity", "A 5 ohm resistor carries 2 A. What is the voltage across it?", ["2.5 V", "7 V", "10 V", "20 V"], 2, "V = IR = 2 x 5."),
    ("Physics", "Electrostatics", "The electric field inside a charged hollow conductor is:", ["Maximum", "Zero", "Infinite", "Equal to the surface field"], 1, "By Gauss's law no charge is enclosed."),
    ("Physics", "Optics", "A convex lens of focal length 0.5 m has a power of:", ["0.5 D", "1 D", "2 D", "5 D"], 2, "P = 1/f."),
    ("Physics", "Magnetism", "A charge moving parallel to a magnetic field experiences:", ["No force", "Maximum force", "A circular path", "A force along the field"], 0, "F = qvB sin 0 = 0."),
    ("Mathematics", "Calculus", "The derivative of x^2 is:", ["x", "2x", "x^3/3", "2"], 1, "Power rule."),
    ("Mathematics", "Calculus", "The integral of 1/x dx is:", ["ln|x| + C", "x + C", "-1/x^2 + C", "e^x + C"], 0, "Standard integral."),
    ("Mathematics", "Probability", "The probability of an even number on a fair die is:", ["1/6", "1/3", "1/2", "2/3"], 2, "Three of six outcomes."),
    ("Mathematics", "Vectors", "The dot product of two perpendicular vectors is:", ["1", "-1", "0", "Undefined"], 2, "cos 90 = 0."),
    ("Mathematics", "Matrices", "The determinant of the 2x2 identity matrix is:", ["0", "1", "2", "4"], 1, "1x1 - 0x0."),
]
EXAM_SCHOOL = "SXH"  # the school that receives sample questions and exams


def guard_environment(env: dict | None = None) -> None:
    if (env if env is not None else os.environ).get("ENVIRONMENT", "").lower() == "production":
        raise SystemExit("Refusing to seed demo data when ENVIRONMENT=production.")


def resolve_password(env: dict | None = None) -> tuple[str, bool]:
    """Return (password, generated)."""
    value = (env if env is not None else os.environ).get("DEMO_PASSWORD")
    return (value, False) if value else (secrets.token_urlsafe(12) + "#1aA", True)


def build_plan() -> dict:
    users = [
        {"school": s["code"], "role": role, "name": name, "email": f"{local}@{s['domain']}"}
        for s in SCHOOLS for role, name, local in USERS[s["code"]]
    ]
    exams = [f"Class 12 {subject} Demo Test" for subject in ("Physics", "Mathematics")]
    return {"schools": SCHOOLS, "users": users, "questions": QUESTIONS, "exams": exams}


def print_plan(plan: dict) -> None:
    print(f"Schools : {', '.join(s['code'] for s in plan['schools'])}")
    for u in plan["users"]:
        print(f"User    : {u['school']:<5} {u['role']:<8} {u['email']}")
    print(f"Content : {len(plan['questions'])} approved questions and {len(plan['exams'])} live exams in {EXAM_SCHOOL}")


async def apply_plan(db, plan: dict, password: str, reset: bool = False) -> None:
    from sqlalchemy import delete, select

    from app.core.security import hash_password
    from app.models.exam import Exam, ExamAttempt
    from app.models.question_bank import Question
    from app.models.school import School
    from app.models.user import User
    from uuid import uuid4

    pw_hash = hash_password(password)
    schools = {}
    for s in plan["schools"]:
        row = (await db.execute(select(School).where(School.code == s["code"]))).scalar_one_or_none()
        if row is None:
            row = School(name=s["name"], code=s["code"], board=s["board"], classes=[11, 12], status="Active")
            db.add(row)
            await db.flush()
        schools[s["code"]] = row
    for u in plan["users"]:
        school = schools[u["school"]]
        found = (await db.execute(select(User).where(User.email == u["email"], User.school_id == school.id))).scalar_one_or_none()
        if found is None:
            db.add(User(name=u["name"], email=u["email"], school_id=school.id, school_name=school.name,
                        role=u["role"], password_hash=pw_hash, status="Active"))
    sid = schools[EXAM_SCHOOL].id
    if reset:
        await db.execute(delete(ExamAttempt).where(ExamAttempt.school_id == sid))
        await db.execute(delete(Exam).where(Exam.school_id == sid))
    have = set((await db.execute(select(Question.stem).where(Question.school_id == sid))).scalars())
    for subject, chapter, stem, options, answer, why in plan["questions"]:
        if stem not in have:
            db.add(Question(paper_id=uuid4(), school_id=sid, stem=stem, board="CBSE", class_level=12,
                            subject=subject, chapter=chapter, topic=chapter, marks=1, difficulty="Easy",
                            confidence=1.0, status="Approved", options=options, correct_option=answer,
                            ai_explanation=why))
    for title in plan["exams"]:
        subject = title.split()[2]
        if not (await db.execute(select(Exam).where(Exam.school_id == sid, Exam.title == title))).first():
            db.add(Exam(title=title, school_id=sid, class_level=12, subject=subject,
                        duration_minutes=30, total_marks=5, status="Live"))
    await db.commit()


async def main(argv: list[str]) -> None:
    guard_environment()
    plan = build_plan()
    print_plan(plan)
    if "--dry-run" in argv:
        print("Dry run: nothing written.")
        return
    password, generated = resolve_password()
    from app.db.database import AsyncSessionLocal, engine

    async with AsyncSessionLocal() as db:
        await apply_plan(db, plan, password, reset="--reset" in argv)
    await engine.dispose()
    print("DEMO_OK: demo data ready (existing rows were left untouched).")
    if generated:
        print(f"DEMO_PASSWORD was not set; generated password (shown once): {password}")


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1:]))
