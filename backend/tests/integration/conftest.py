import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))  # for pg_support

import pg_support  # noqa: E402


@pytest.fixture(scope="session")
def pg():
    """Throwaway PostgreSQL: migrated, non-bypass app role, two seeded schools (Alpha, Beta)."""
    if pg_support.database_url() is None:
        pytest.skip(pg_support.SKIP_REASON)
    env = pg_support.make_env()
    yield env
    env.close()
