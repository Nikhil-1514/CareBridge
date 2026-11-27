"""CareBridge backend – database engine and session management."""

from pathlib import Path
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session

BASE_DIR = Path(__file__).resolve().parent
DATABASE_URL = f"sqlite:///{BASE_DIR / 'carebridge.db'}"

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
)


# Enable SQLite foreign-key enforcement (off by default in SQLite).
@event.listens_for(engine, "connect")
def _set_sqlite_pragma(dbapi_conn, _connection_record):
    cursor = dbapi_conn.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


class Base(DeclarativeBase):
    pass


def migrate_db():
    """Ensure newly introduced tables and columns exist in SQLite without dropping data."""
    # 1. Create any newly declared tables (e.g. specialist_responses)
    Base.metadata.create_all(bind=engine)

    # 2. Add columns if missing in existing tables
    with engine.connect() as conn:
        res = conn.execute(text("PRAGMA table_info(referrals)")).fetchall()
        cols = {row[1] for row in res}
        if cols:
            if "attendance_status" not in cols:
                conn.execute(text("ALTER TABLE referrals ADD COLUMN attendance_status VARCHAR"))
            if "attended_at" not in cols:
                conn.execute(text("ALTER TABLE referrals ADD COLUMN attended_at DATETIME"))
            if "disposition" not in cols:
                conn.execute(text("ALTER TABLE referrals ADD COLUMN disposition VARCHAR"))
            if "disposition_notes" not in cols:
                conn.execute(text("ALTER TABLE referrals ADD COLUMN disposition_notes TEXT"))
            conn.commit()


def get_db():
    """FastAPI dependency – yields a session, commits on success, rolls back on error."""
    db = Session(engine)
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
