"""Database engine, session factory and declarative base."""

from collections.abc import Generator
from typing import Any

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import settings


class Base(DeclarativeBase):
    """Declarative base class for all ORM models."""


def build_connect_args(url: str) -> dict[str, Any]:
    """DBAPI connect args per backend: SQLite thread check off; Postgres sessions pinned to UTC."""
    if url.startswith("sqlite"):
        return {"check_same_thread": False}
    if url.startswith("postgres"):
        return {"options": "-c timezone=UTC"}
    return {}


_connect_args: dict[str, Any] = build_connect_args(settings.DATABASE_URL)

engine: Engine = create_engine(
    settings.DATABASE_URL,
    connect_args=_connect_args,
    pool_pre_ping=not settings.is_sqlite,
)

if settings.is_sqlite:

    @event.listens_for(engine, "connect")
    def _enable_sqlite_foreign_keys(dbapi_connection: Any, _connection_record: Any) -> None:
        """Enable foreign key enforcement on every new SQLite connection (needed for ON DELETE CASCADE)."""
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a database session that is always closed afterwards."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
