import sqlite3
from contextlib import contextmanager
from datetime import date, datetime
from pathlib import Path

from stats import study_day

#folder to run it from
BASE_DIR = Path(__file__).parent
DB_FILE = BASE_DIR / "study_tracker.db"
SCHEMA_FILE = BASE_DIR / "schema.sql"

SESSION_SOURCES = ("manual", "timer")
SESSION_ERROR = "Could not save the session. Check the subject exists."

class TimerError(ValueError):
    """The timer is in the wrong state (already running or is not running)"""

@contextmanager
def connect():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

def init_db():
    with connect() as conn:
        conn.executescript(SCHEMA_FILE.read_text())

#SUBJECTS
def add_subject(name: str) -> int:
    name = name.strip()
    if not name:
        raise ValueError("Subject name cannot be empty.")
    try:
        with connect() as conn:
            cursor = conn.execute("INSERT INTO subjects (name) VALUES (?)",(name,))
            return cursor.lastrowid
    except sqlite3.IntegrityError:
        raise ValueError(f"Subject '{name}' already exists.") from None

def list_subjects(include_archived: bool = False) -> list[dict]:
    sql = "SELECT id, name, archived FROM subjects"
    if not include_archived:
        sql += " WHERE archived = 0"
    sql += " ORDER BY name"
    with connect() as conn:
        return [dict(row) for row in conn.execute(sql)]

#SESSIONS
def _insert_session(conn, subject_id, minutes, day, source, started_at, note) -> int:
    if isinstance(minutes, bool) or not isinstance(minutes, int) or minutes <= 0:
        raise ValueError("Minutes must be a whole number above 0.")
    if source not in SESSION_SOURCES:
        raise ValueError("Source must be 'manual' or 'timer'.")
    if day is None:
        #the study day follows the 4:00 rollover rule
        day = study_day(datetime.now()).isoformat()
    else:
        try:
            day = date.fromisoformat(day).isoformat()
        except (TypeError, ValueError):
            raise ValueError("Date must look like YYYY-MM-DD.") from None
    try:
        cursor = conn.execute(
            "INSERT INTO sessions (subject_id, minutes, date, started_at, source, note) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (subject_id, minutes, day, started_at, source, note),
        )
    except sqlite3.IntegrityError:
        raise ValueError(SESSION_ERROR) from None
    return cursor.lastrowid

def add_session(
    subject_id: int,
    minutes: int,
    day: str | None = None,
    source: str = "manual",
    started_at: str | None = None,
    note: str | None = None,
) -> int:
    with connect() as conn:
        return _insert_session(conn, subject_id, minutes, day, source, started_at, note)
    
def list_sessions(limit: int | None = None) -> list[dict]:
    sql = """
        SELECT sessions.id, sessions.subject_id, subjects.name AS subject, sessions.minutes,
               sessions.date, sessions.source, sessions.note
        FROM sessions
        JOIN subjects ON subjects.id = sessions.subject_id
        ORDER BY sessions.date DESC, sessions.id DESC
    """
    params = ()
    if limit is not None:
        sql += " LIMIT ?"
        params = (limit,)
    with connect() as conn:
        return [dict(row) for row in conn.execute(sql, params)]

#TIMER
def get_active_timer() -> datetime | None:
    with connect() as conn:
        row = conn.execute("SELECT started_at FROM active_timer WHERE id = 1").fetchone()
    return datetime.fromisoformat(row["started_at"]) if row else None

def start_timer(now: datetime | None = None) -> datetime:
    started = (now or datetime.now()).replace(microsecond=0)
    try:
        with connect() as conn:
            conn.execute("INSERT INTO active_timer (id, started_at) VALUES (1, ?)", (started.isoformat(),))
    except sqlite3.IntegrityError:
        raise TimerError("A timer is already running.") from None
    return started

def discard_timer() -> bool:
    with connect() as conn:
        return conn.execute("DELETE FROM active_timer WHERE id = 1").rowcount > 0

def stop_timer(subject_id: int, minutes: int, note: str | None = None) -> int:
    with connect() as conn:
        row = conn.execute("SELECT started_at FROM active_timer WHERE id =1").fetchone()
        if row is None:
            raise TimerError("No timer is running.")
        started = datetime.fromisoformat(row["started_at"])
        session_id = _insert_session(
            conn,
            subject_id,
            minutes,
            study_day(started).isoformat(),
            "timer",
            started.isoformat(),
            note,
        )
        conn.execute("DELETE FROM active_timer WHERE id = 1")
        return session_id




