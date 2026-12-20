"""Demo data: users from seed.py plus approved MCQs. --reset clears attempts and exams."""

import asyncio
import sys
from pathlib import Path
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parent))
from seed import seed  # noqa: E402  (also puts backend/ on the path)

from sqlalchemy import delete, select  # noqa: E402
from app.db.database import AsyncSessionLocal, engine  # noqa: E402
from app.models.exam import Exam, ExamAttempt  # noqa: E402
from app.models.question_bank import Question  # noqa: E402
from app.models.school import School  # noqa: E402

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


async def main() -> None:
    await seed()
    async with AsyncSessionLocal() as db:
        school = (await db.execute(select(School).where(School.code == "SXH"))).scalar_one()
        if "--reset" in sys.argv:
            await db.execute(delete(ExamAttempt).where(ExamAttempt.school_id == school.id))
            await db.execute(delete(Exam).where(Exam.school_id == school.id))
        have = set((await db.execute(select(Question.stem).where(Question.school_id == school.id))).scalars())
        for subject, chapter, stem, options, answer, why in QUESTIONS:
            if stem not in have:
                db.add(Question(
                    paper_id=uuid4(), school_id=school.id, stem=stem, board="CBSE", class_level=12,
                    subject=subject, chapter=chapter, topic=chapter, marks=1, difficulty="Easy",
                    confidence=1.0, status="Approved", options=options, correct_option=answer,
                    ai_explanation=why,
                ))
        for subject in ("Physics", "Mathematics"):
            title = f"Class 12 {subject} Demo Test"
            found = (await db.execute(select(Exam).where(Exam.school_id == school.id, Exam.title == title))).first()
            if not found:
                db.add(Exam(title=title, school_id=school.id, class_level=12, subject=subject,
                            duration_minutes=30, total_marks=10, status="Live"))
        await db.commit()
    await engine.dispose()
    print("DEMO_OK: users, 10 questions and 2 live exams ready")


if __name__ == "__main__":
    asyncio.run(main())
