"""Shared helpers for tests that need a REAL PostgreSQL (row-level security, pooling, constraints).

They run only when TEST_DATABASE_URL points at a THROWAWAY database, e.g.

    postgresql+asyncpg://postgres:postgres@localhost:5432/academia_test

The URL's user must be a superuser (it creates a non-bypass role and applies the migrations). The
shared remote database is never used: hosts containing "aiven" are refused, and any non-local host
needs TEST_DATABASE_ALLOW_REMOTE=1. See backend/tests/README.md.
"""

from __future__ import annotations

import asyncio
import os
import subprocess
import sys
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlparse, urlunparse

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

BACKEND = Path(__file__).resolve().parents[1]
for _p in (str(BACKEND), str(BACKEND.parent)):  # app.* and ai_engine.*
    if _p not in sys.path:
        sys.path.insert(0, _p)
APP_ROLE = "academia_rls_test"
APP_PASSWORD = "rls_test_pw"
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "postgres"}
SKIP_REASON = "TEST_DATABASE_URL is not set (these tests need a throwaway PostgreSQL; see backend/tests/README.md)"


def database_url() -> str | None:
    raw = os.getenv("TEST_DATABASE_URL", "").strip()
    if not raw:
        return None
    if raw.startswith("postgresql://"):
        raw = raw.replace("postgresql://", "postgresql+asyncpg://", 1)
    host = (urlparse(raw).hostname or "").lower()
    if "aiven" in host:
        raise RuntimeError("TEST_DATABASE_URL points at the shared Aiven database; refusing to run")
    if host not in LOCAL_HOSTS and os.getenv("TEST_DATABASE_ALLOW_REMOTE") != "1":
        raise RuntimeError(f"TEST_DATABASE_URL host {host!r} is not local; set TEST_DATABASE_ALLOW_REMOTE=1 if it is a throwaway database")
    return raw


def _with_credentials(url: str, user: str, password: str) -> str:
    parts = urlparse(url)
    host = parts.hostname or "localhost"
    netloc = f"{user}:{password}@{host}" + (f":{parts.port}" if parts.port else "")
    return urlunparse(parts._replace(netloc=netloc))


class PgEnv:
    """One event loop + admin (superuser) and app (non-bypass, RLS-enforced) engines."""

    def __init__(self, url: str) -> None:
        self.loop = asyncio.new_event_loop()
        self.admin_url = url
        self.app_url = _with_credentials(url, APP_ROLE, APP_PASSWORD)
        self.admin_engine = create_async_engine(self.admin_url, pool_size=2, max_overflow=0)
        self.admin_sm = async_sessionmaker(self.admin_engine, expire_on_commit=False)
        self._app_engines: list = []
        self.schools: dict[str, dict] = {}

    def run(self, coro):
        return self.loop.run_until_complete(coro)

    def app_sessionmaker(self, pool_size: int = 3, max_overflow: int = 0):
        engine = create_async_engine(self.app_url, pool_size=pool_size, max_overflow=max_overflow, pool_pre_ping=False)
        self._app_engines.append(engine)
        return async_sessionmaker(engine, expire_on_commit=False)

    def close(self) -> None:
        async def _close():
            for engine in self._app_engines:
                await engine.dispose()
            await self.admin_engine.dispose()

        self.run(_close())
        self.loop.close()

    # ---- setup -------------------------------------------------------------------------
    def migrate(self) -> None:
        """alembic upgrade head against the throwaway database (idempotent)."""
        env = {**os.environ, "DATABASE_URL": self.admin_url, "PYTHONPATH": f".{os.pathsep}..", "ENVIRONMENT": "test"}
        done = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            cwd=BACKEND, env=env, capture_output=True, text=True, timeout=300,
        )
        if done.returncode != 0:
            raise RuntimeError(f"alembic upgrade failed:\n{done.stdout[-1500:]}\n{done.stderr[-1500:]}")

    async def _create_role(self) -> None:
        stmts = [
            f"DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '{APP_ROLE}') "
            f"THEN CREATE ROLE {APP_ROLE} LOGIN PASSWORD '{APP_PASSWORD}'; END IF; END $$",
            f"ALTER ROLE {APP_ROLE} NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE",
            f"GRANT USAGE ON SCHEMA public TO {APP_ROLE}",
            f"GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO {APP_ROLE}",
            f"GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO {APP_ROLE}",
        ]
        async with self.admin_engine.begin() as conn:
            for stmt in stmts:
                await conn.execute(text(stmt))

    async def assert_role_enforces_rls(self) -> None:
        async with self.admin_engine.connect() as conn:
            row = (await conn.execute(text("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = :r"), {"r": APP_ROLE})).one()
        assert not row.rolsuper and not row.rolbypassrls, "test role must not bypass RLS"

    async def seed_school(self, label: str) -> dict:
        """Insert one school with a teacher, HOD, student, an approved paper + questions, a Live exam
        and an in-progress attempt, as the superuser (which bypasses RLS)."""
        from app.models.exam import Exam, ExamAttempt
        from app.models.question_bank import Paper, Question
        from app.models.school import School
        from app.models.user import User

        sfx = uuid.uuid4().hex[:8]
        school = School(name=f"{label} School {sfx}", code=f"{label[:3].upper()}{sfx}", board="CBSE", classes=[12], students=1)
        ids: dict = {"label": label}
        async with self.admin_sm() as s:
            s.add(school)
            await s.flush()
            users = {}
            for role in ("Teacher", "HOD", "Student"):
                u = User(name=f"{label} {role}", email=f"{role.lower()}-{sfx}@{label.lower()}.test", school_id=school.id, school_name=school.name, role=role, password_hash="x")
                s.add(u)
                users[role] = u
            await s.flush()
            paper = Paper(school_id=school.id, uploaded_by_id=users["Teacher"].id, title=f"{label} Physics 2024", board="CBSE", class_level=12,
                          subject="Physics", chapter="Electrostatics", topic="Gauss's law", resource_type="Question Paper", year="2024",
                          r2_key=f"papers/{sfx}.pdf", file_size_bytes=1024, status="Approved", visibility="Private")
            s.add(paper)
            await s.flush()
            qs = [Question(paper_id=paper.id, school_id=school.id, stem=f"{label} question {i}: state Gauss's law number {i}", board="CBSE", class_level=12,
                           subject="Physics", chapter="Electrostatics", topic="Gauss's law", marks=2, difficulty="Easy", confidence=0.9, status="Approved")
                  for i in range(3)]
            s.add_all(qs)
            await s.flush()
            exam = Exam(title=f"{label} Unit Test", school_id=school.id, class_level=12, subject="Physics", duration_minutes=30, total_marks=6,
                        question_ids=[str(q.id) for q in qs], status="Live")
            s.add(exam)
            await s.flush()
            attempt = ExamAttempt(exam_id=exam.id, student_id=users["Student"].id, student_name=users["Student"].name,
                                  started_at=datetime.now(timezone.utc), deadline_at=datetime.now(timezone.utc) + timedelta(minutes=30),
                                  max_score=6.0, status="In Progress", idempotency_key=f"seed-{sfx}", school_id=school.id)
            s.add(attempt)
            await s.commit()
            ids.update(school_id=school.id, paper_id=paper.id, exam_id=exam.id, attempt_id=attempt.id,
                       teacher_id=users["Teacher"].id, hod_id=users["HOD"].id, student_id=users["Student"].id,
                       question_ids=[q.id for q in qs], student_name=users["Student"].name)
        self.schools[label] = ids
        return ids


def make_env() -> PgEnv:
    url = database_url()
    if url is None:
        pytest.skip(SKIP_REASON, allow_module_level=False)
    from app.core.config import settings

    if str(settings.DATABASE_URL).split("?")[0] == url.split("?")[0]:
        raise RuntimeError("TEST_DATABASE_URL equals the application DATABASE_URL; refusing to run")
    env = PgEnv(url)
    try:
        env.migrate()
        env.run(env._create_role())
        env.run(env.assert_role_enforces_rls())
        env.run(env.seed_school("Alpha"))
        env.run(env.seed_school("Beta"))
    except Exception:
        env.close()
        raise
    return env


def use_app_pool(monkeypatch, env: PgEnv, pool_size: int = 3, max_overflow: int = 0):
    """Point app.db.database.get_db at a pool of the NON-bypass role (restored after the test)."""
    from app.db import database

    sm = env.app_sessionmaker(pool_size, max_overflow)
    monkeypatch.setattr(database, "AsyncSessionLocal", sm)
    return sm


@asynccontextmanager
async def tenant_session(school_id):
    """A session bound exactly like production: app.db.database.get_db(school_id)."""
    from app.db import database

    agen = database.get_db(str(school_id) if school_id else None)
    session = await agen.__anext__()
    try:
        yield session
    finally:
        await agen.aclose()


def snapshot(obj):
    """Copy an ORM row's columns into a plain object: get_db rolls back (expires) the session on exit."""
    from types import SimpleNamespace

    table = getattr(obj, "__table__", None)
    if table is None:
        return obj
    return SimpleNamespace(**{c.key: getattr(obj, c.key) for c in table.columns})
