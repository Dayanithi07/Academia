from urllib.parse import urlparse

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy import event, text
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


def _bind_tenant_on_first_use(session: AsyncSession, school_id: str) -> None:
    """Set the RLS school on the session's first transaction instead of when it is created, so a
    request answered from the cache never touches the database."""

    @event.listens_for(session.sync_session, "after_begin")
    def _set_tenant(sync_session, _transaction, connection) -> None:
        if sync_session.info.get("tenant_bound"):
            return
        connection.execute(
            text("SELECT set_config('app.current_school_id', :sid, false)"), {"sid": school_id}
        )
        sync_session.info["tenant_bound"] = True


async def get_db(school_id: str | None = None):
    """Yield an async DB session, optionally binding PostgreSQL RLS tenant context."""
    async with AsyncSessionLocal() as session:
        is_pg = session.bind is not None and session.bind.dialect.name == "postgresql"
        if school_id and is_pg:
            _bind_tenant_on_first_use(session, school_id)
        try:
            yield session
        finally:
            if session.sync_session.info.get("tenant_bound"):
                try:
                    await session.rollback()
                    await session.execute(text("RESET app.current_school_id"))
                except Exception:
                    pass
