"""Seed 2 schools and 1 demo user per role (Admin, HOD, Teacher, Student) in each school."""

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from sqlalchemy import select
from app.core.security import hash_password
from app.db.database import AsyncSessionLocal
from app.models.school import School
from app.models.user import User

DEMO_SCHOOLS = [
    {"name": "Delhi Public Academy", "code": "DPA", "board": "CBSE", "classes": [10, 12]},
    {"name": "St. Xavier's High School", "code": "SXH", "board": "CBSE", "classes": [10, 12]},
]

DEMO_USERS = [
    # School 1: Delhi Public Academy (DPA)
    ("Arjun Kulkarni", "admin@dpa-cbse.edu.in", "DPA", "Admin"),
    ("Dr. Kavita Rao", "hod@dpa-cbse.edu.in", "DPA", "HOD"),
    ("Priya Sharma", "teacher@dpa-cbse.edu.in", "DPA", "Teacher"),
    ("Rohan Das", "student@dpa-cbse.edu.in", "DPA", "Student"),
    # School 2: St. Xavier's High School (SXH)
    ("Vikram Mehta", "admin@sxh.edu.in", "SXH", "Admin"),
    ("Dr. Meera Nair", "m.nair@sxh.edu.in", "SXH", "HOD"),
    ("Rohan Verma", "r.verma@sxh.edu.in", "SXH", "Teacher"),
    ("Ananya Iyer", "a.iyer@sxh.edu.in", "SXH", "Student"),
]


async def seed() -> None:
    async with AsyncSessionLocal() as db:
        school_map: dict[str, School] = {}
        for sdata in DEMO_SCHOOLS:
            res = await db.execute(select(School).where(School.code == sdata["code"]))
            school = res.scalar_one_or_none()
            if not school:
                school = School(
                    name=sdata["name"],
                    code=sdata["code"],
                    board=sdata["board"],
                    classes=sdata["classes"],
                    students=0,
                    status="Active",
                )
                db.add(school)
                await db.flush()
            school_map[sdata["code"]] = school

        pw_hash = hash_password("Academia#2026")
        for name, email, code, role in DEMO_USERS:
            ures = await db.execute(select(User).where(User.email == email))
            if not ures.scalar_one_or_none():
                school = school_map[code]
                db.add(
                    User(
                        name=name,
                        email=email,
                        school_id=school.id,
                        school_name=school.name,
                        role=role,
                        password_hash=pw_hash,
                        status="Active",
                    )
                )

        await db.commit()
        print("SEED_OK: 2 schools + 8 demo users (Admin/HOD/Teacher/Student each) ready")


if __name__ == "__main__":
    asyncio.run(seed())
