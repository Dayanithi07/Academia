#!/usr/bin/env python3
"""Pre-deploy readiness check. Run it with the production environment variables exported:

    python scripts/check_production_ready.py

Reads os.environ only (never .env files), prints a PASS/WARN/FAIL table and exits 1 on any
FAIL. Secret values are never printed.
"""

from __future__ import annotations

import importlib.util
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _load_checks():
    spec = importlib.util.spec_from_file_location("production_checks", ROOT / "backend" / "app" / "core" / "production_checks.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules["production_checks"] = module  # dataclasses needs the module registered
    spec.loader.exec_module(module)
    return module


def _read(rel: str, root: Path) -> str:
    path = root / rel
    return path.read_text(encoding="utf-8", errors="replace") if path.exists() else ""


def repo_checks(root: Path = ROOT) -> list[tuple[str, str, str]]:
    """(status, name, detail) for deploy blockers found in the repository files."""
    rows: list[tuple[str, str, str]] = []

    headers = _read("frontend/public/_headers", root)
    n = headers.count("YOUR-API-HOST")
    rows.append(("FAIL", "csp_api_host", "placeholder YOUR-API-HOST still in frontend/public/_headers") if n
                else ("PASS", "csp_api_host", "no API-host placeholder left in _headers"))

    reqs = _read("backend/requirements.txt", root)
    uses_magic = False
    for folder in ("backend/app", "worker", "ai_engine"):
        for py in (root / folder).rglob("*.py"):
            if re.search(r"^\s*(import magic|from magic import)", py.read_text(encoding="utf-8", errors="replace"), re.M):
                uses_magic = True
    if re.search(r"^python-magic", reqs, re.M) and not uses_magic:
        rows.append(("FAIL", "python_magic", "python-magic is listed in backend/requirements.txt but never imported"))
    else:
        rows.append(("PASS", "python_magic", "no unused python-magic dependency"))

    versions: dict[str, str] = {}
    for rel in ["Dockerfile", *sorted(str(p.relative_to(root)).replace("\\", "/") for p in (root / "infrastructure/docker").glob("*.Dockerfile"))]:
        m = re.search(r"^FROM\s+python:(\d+\.\d+)", _read(rel, root), re.M)
        if m:
            versions[rel] = m.group(1)
    ci = _read(".github/workflows/ci.yml", root)
    for i, v in enumerate(sorted(set(re.findall(r'python-version:\s*"?(\d+\.\d+)', ci)))):
        versions[f"ci.yml#{i}"] = v
    distinct = sorted(set(versions.values()))
    rows.append(("PASS", "python_version", f"all use Python {distinct[0]}") if len(distinct) == 1
                else ("FAIL", "python_version", "mixed Python versions: " + ", ".join(f"{k}={v}" for k, v in versions.items())))

    unpinned = [l.strip() for l in reqs.splitlines() if l.strip() and not l.startswith("#") and not re.search(r"(>=|==|~=|<=|<|>)\s*\d", l)]
    rows.append(("WARN", "requirements_pins", "no version specifier: " + ", ".join(unpinned)) if unpinned
                else ("PASS", "requirements_pins", "every backend requirement has a version specifier"))
    lowerbound = [l for l in reqs.splitlines() if ">=" in l and "," not in l]
    if lowerbound:
        rows.append(("WARN", "requirements_lower_bounds", f"{len(lowerbound)} requirements are lower bounds only (>=); builds are not reproducible, consider a lock file"))
    return rows


def main(env=None, root: Path = ROOT) -> int:
    env = dict(os.environ if env is None else env)
    pc = _load_checks()
    rows: list[tuple[str, str, str]] = []
    findings = pc.evaluate(env)
    seen = {f.code for f in findings}
    for f in findings:
        rows.append(("FAIL" if f.level == pc.FAIL else "WARN", f.code, f.message))
    for code in ("environment", "jwt_secret", "database_url", "redis_url", "redis_tls", "cors", "frontend_url", "r2", "debug"):
        if code not in seen:
            rows.append(("PASS", code, "ok"))
    rows.extend(repo_checks(root))

    order = {"FAIL": 0, "WARN": 1, "PASS": 2}
    rows.sort(key=lambda r: order[r[0]])
    width = max(len(r[1]) for r in rows)
    print(f"{'STATUS':<7}{'CHECK':<{width + 2}}DETAIL")
    for status, name, detail in rows:
        print(f"{status:<7}{name:<{width + 2}}{detail}")
    fails = sum(r[0] == "FAIL" for r in rows)
    warns = sum(r[0] == "WARN" for r in rows)
    print(f"\n{fails} failure(s), {warns} warning(s)")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
