from urllib.parse import urlparse

from fastapi import Depends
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


def _bind_rls_on_first_use(
    session: AsyncSession, school_id: str | None = None, bypass_rls: bool = False
) -> None:
    """Bind RLS GUCs on every transaction in this session so pooled connections stay scoped after commits."""
    if session.sync_session.info.get("_rls_listener_attached"):
        return
    session.sync_session.info["_rls_listener_attached"] = True

    @event.listens_for(session.sync_session, "after_begin")
    def _set_tenant(sync_session, _transaction, connection) -> None:
        if bypass_rls:
            connection.execute(text("SELECT set_config('app.rls_bypass', 'on', true)"))
        if school_id:
            connection.execute(
                text("SELECT set_config('app.current_school_id', :sid, true)"), {"sid": school_id}
            )
        sync_session.info["tenant_bound"] = True


async def get_db(school_id: str | None = None, bypass_rls: bool = False):
    """Yield an async DB session, optionally binding PostgreSQL RLS tenant or admin context."""
    async with AsyncSessionLocal() as session:
        is_pg = session.bind is not None and session.bind.dialect.name == "postgresql"
        if (school_id or bypass_rls) and is_pg:
            _bind_rls_on_first_use(session, school_id=school_id, bypass_rls=bypass_rls)
        try:
            yield session
        finally:
            if session.sync_session.info.get("tenant_bound"):
                try:
                    await session.rollback()
                    if school_id:
                        await session.execute(text("RESET app.current_school_id"))
                    if bypass_rls:
                        await session.execute(text("RESET app.rls_bypass"))
                except Exception:
                    pass


async def get_admin_db(db: AsyncSession = Depends(get_db)):
    """Bind Platform Admin RLS bypass on top of `get_db` (preserves test overrides)."""
    bind = getattr(db, "bind", None)
    if bind is not None and bind.dialect.name == "postgresql":
        _bind_rls_on_first_use(db, bypass_rls=True)
        await db.execute(text("SELECT set_config('app.rls_bypass', 'on', true)"))
    yield db
