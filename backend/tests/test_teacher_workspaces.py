"""End-to-end API tests for Shared Teacher Workspaces (same-school collaboration & isolation)."""

from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings
from app.dependencies.auth import CurrentUser, get_current_user, get_tenant_db
from app.main import app
from app.models.notification import Notification
from app.models.user import User
from app.models.workspace import (
    TeacherWorkspace,
    WorkspaceComment,
    WorkspaceItem,
    WorkspaceMember,
)


@pytest.fixture
def workspace_client(monkeypatch):
    import asyncio

    monkeypatch.setattr(settings, "ENVIRONMENT", "development")

    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    tables = [
        User.__table__,
        Notification.__table__,
        TeacherWorkspace.__table__,
        WorkspaceMember.__table__,
        WorkspaceItem.__table__,
        WorkspaceComment.__table__,
    ]

    school_a_id = uuid4()
    school_b_id = uuid4()
    teacher_a1_id = uuid4()
    teacher_a2_id = uuid4()
    teacher_b_id = uuid4()
    student_a_id = uuid4()

    async def init_db():
        async with engine.begin() as conn:
            await conn.run_sync(lambda sync_conn: [t.create(sync_conn) for t in tables])
        sm = async_sessionmaker(engine, expire_on_commit=False)
        async with sm() as s:
            s.add_all(
                [
                    User(id=teacher_a1_id, name="Rahul Verma", email="r.verma@dpa.edu.in", school_id=school_a_id, role="Teacher"),
                    User(id=teacher_a2_id, name="Neha Gupta", email="n.gupta@dpa.edu.in", school_id=school_a_id, role="Teacher"),
                    User(id=teacher_b_id, name="Other Teacher", email="t@sxh.edu.in", school_id=school_b_id, role="Teacher"),
                    User(id=student_a_id, name="Student A", email="s@dpa.edu.in", school_id=school_a_id, role="Student"),
                ]
            )
            await s.commit()
        return sm

    sm = asyncio.run(init_db())
    current = {
        "user": CurrentUser(user_id=str(teacher_a1_id), role="Teacher", school_id=str(school_a_id))
    }

    async def override_db():
        async with sm() as session:
            yield session

    def override_user():
        return current["user"]

    app.dependency_overrides[get_tenant_db] = override_db
    app.dependency_overrides[get_current_user] = override_user

    try:
        with TestClient(app, raise_server_exceptions=False) as client:
            yield {
                "client": client,
                "set_user": lambda u: current.__setitem__("user", u),
                "school_a_id": school_a_id,
                "school_b_id": school_b_id,
                "teacher_a1_id": teacher_a1_id,
                "teacher_a2_id": teacher_a2_id,
                "teacher_b_id": teacher_b_id,
                "student_a_id": student_a_id,
            }
    finally:
        app.dependency_overrides.clear()
        asyncio.run(engine.dispose())


def test_shared_workspace_collaboration_and_school_isolation(workspace_client):
    c = workspace_client["client"]
    set_user = workspace_client["set_user"]
    school_a = workspace_client["school_a_id"]
    school_b = workspace_client["school_b_id"]

    # Class 11 rejected with 422
    bad = c.post(
        "/api/v1/teacher/workspaces",
        json={"title": "Invalid Class", "class_level": 11, "subject": "Physics", "section": "A"},
    )
    assert bad.status_code == 422

    # Teacher A1 creates a shared workspace
    created = c.post(
        "/api/v1/teacher/workspaces",
        json={"title": "Class 12 Physics · Section A Unit Test", "class_level": 12, "subject": "Physics", "section": "A"},
    )
    assert created.status_code == 201
    ws = created.json()
    ws_id = ws["id"]
    assert ws["is_member"] is True
    assert len(ws["members"]) == 1

    # Teacher A2 (same school) lists, joins, adds a question, updates marks, and comments
    set_user(
        CurrentUser(
            user_id=str(workspace_client["teacher_a2_id"]),
            role="Teacher",
            school_id=str(school_a),
        )
    )
    listed = c.get("/api/v1/teacher/workspaces?subject=Physics&section=A")
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert listed.json()[0]["is_member"] is False

    joined = c.post(f"/api/v1/teacher/workspaces/{ws_id}/join")
    assert joined.status_code == 200
    assert joined.json()["is_member"] is True
    assert len(joined.json()["members"]) == 2

    added = c.post(
        f"/api/v1/teacher/workspaces/{ws_id}/items",
        json={
            "stem": "State Gauss's Law in electrostatics.",
            "question_type": "short",
            "marks": 3,
            "chapter": "Electrostatics",
            "topic": "Gauss's Law",
            "difficulty": "Medium",
        },
    )
    assert added.status_code == 201
    item_id = added.json()["id"]
    assert added.json()["added_by_name"] == "Neha Gupta"

    patched = c.patch(f"/api/v1/teacher/workspaces/{ws_id}/items/{item_id}", json={"marks": 5})
    assert patched.status_code == 200
    assert patched.json()["marks"] == 5

    commented = c.post(
        f"/api/v1/teacher/workspaces/{ws_id}/comments",
        json={"body": "Increased Q1 to 5 marks for derivation."},
    )
    assert commented.status_code == 201
    assert len(c.get(f"/api/v1/teacher/workspaces/{ws_id}").json()["comments"]) == 1

    ready = c.patch(f"/api/v1/teacher/workspaces/{ws_id}/status", json={"status": "Ready"})
    assert ready.status_code == 200
    assert ready.json()["status"] == "Ready"
    assert ready.json()["total_marks"] == 5

    # Cross-school teacher gets 404 on every workspace action
    set_user(
        CurrentUser(
            user_id=str(workspace_client["teacher_b_id"]),
            role="Teacher",
            school_id=str(school_b),
        )
    )
    assert c.get(f"/api/v1/teacher/workspaces/{ws_id}").status_code == 404
    assert c.post(f"/api/v1/teacher/workspaces/{ws_id}/join").status_code == 404
    assert c.delete(f"/api/v1/teacher/workspaces/{ws_id}").status_code == 404

    # Student gets 403
    set_user(
        CurrentUser(
            user_id=str(workspace_client["student_a_id"]),
            role="Student",
            school_id=str(school_a),
        )
    )
    assert c.get("/api/v1/teacher/workspaces").status_code == 403
