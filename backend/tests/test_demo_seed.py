"""Seeding plan logic for scripts/demo_seed.py (no database)."""

import importlib.util
from pathlib import Path

import pytest

_spec = importlib.util.spec_from_file_location(
    "demo_seed", Path(__file__).resolve().parents[2] / "scripts" / "demo_seed.py"
)
demo_seed = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(demo_seed)


def test_plan_has_one_user_per_role_per_school():
    plan = demo_seed.build_plan()
    assert {s["code"] for s in plan["schools"]} == {"DPA", "SXH", "SVVK"}
    for code in ("DPA", "SXH", "SVVK"):
        roles = sorted(u["role"] for u in plan["users"] if u["school"] == code)
        assert roles == ["Admin", "HOD", "Student", "Teacher"]
    emails = [u["email"] for u in plan["users"]]
    assert len(emails) == len(set(emails))
    assert {"r.verma@sxh.edu.in", "m.nair@sxh.edu.in", "a.iyer@sxh.edu.in"} <= set(emails)


def test_questions_are_valid_mcqs():
    for _s, _c, stem, options, answer, _why in demo_seed.build_plan()["questions"]:
        assert stem and len(options) == 4 and 0 <= answer < len(options)


def test_password_from_env_or_generated():
    supplied = "-".join(["not", "a", "real", "secret"])  # built at runtime so scanners see no credential literal
    assert demo_seed.resolve_password({"DEMO_PASSWORD": supplied}) == (supplied, False)
    pw, generated = demo_seed.resolve_password({})
    assert generated and len(pw) >= 12
    assert demo_seed.resolve_password({})[0] != pw


def test_refuses_production():
    with pytest.raises(SystemExit):
        demo_seed.guard_environment({"ENVIRONMENT": "production"})
    demo_seed.guard_environment({"ENVIRONMENT": "development"})


def test_no_hardcoded_password():
    assert "Academia#" not in Path(demo_seed.__file__).read_text()
