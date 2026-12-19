from urllib.parse import urlparse

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import text
from app.core.config import settings

_database_url = str(settings.DATABASE_URL).replace("?sslmode=require", "")
_connect_args = (
    {"ssl": "require"}
    if urlparse(_database_url).hostname not in ("localhost", "127.0.0.1", None)
    else {}
)

engine = create_async_engine(
    _database_url,
    pool_size=5,
    max_overflow=5,
    pool_pre_ping=True,
    connect_args=_connect_args,
)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_db(school_id: str | None = None):
    """Yield an async DB session, optionally binding PostgreSQL RLS tenant context."""
    async with AsyncSessionLocal() as session:
        if school_id:
            await session.execute(
                text("SELECT set_config('app.current_school_id', :sid, true)"),
                {"sid": school_id},
            )
        yield session
