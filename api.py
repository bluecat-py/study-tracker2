from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path


from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles


import storage
from models import (
    Created,
    HistoryOut,
    SessionIn,
    SessionOut,
    SubjectIn,
    SubjectOut,
    TimerOut,
    TimerStopIn,
    TodayOut,
)
from stats import (
    STREAK_MIN_MINUTES,
    best_streak,
    current_streak,
    elapsed_seconds,
    group_by_day,
    last_days,
    minutes_per_day,
    minutes_per_subject,
    study_day,
    suggested_minutes,
)
from storage import TimerError

DAILY_GOAL_MINUTES = 60 #Setting
STATIC_DIR = Path(__file__).parent / "static"


@asynccontextmanager
async def lifespan(app: FastAPI):
    storage.init_db()
    yield


app = FastAPI(title="Study Tracker", lifespan=lifespan)

#SUBJECTS
@app.get("/api/subjects", response_model=list[SubjectOut])
def get_subjects():
    return storage.list_subjects()

@app.post("/api/subjects", response_model=SubjectOut, status_code=201)
def create_subject(payload: SubjectIn):
    try:
        subject_id = storage.add_subject(payload.name)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from None
    return {"id": subject_id, "name": payload.name, "archived": False}
    
#SESSIONS
@app.get("/api/sessions", response_model=list[SessionOut])
def get_sessions(limit: int | None = Query(default=None, ge=1, le=500)):
    return storage.list_sessions(limit=limit)

@app.post("/api/sessions", response_model=Created, status_code=201)
def create_session(payload: SessionIn):
    if payload.date:
        day = payload.date.isoformat()
    else:
        day = None
    try:
        session_id = storage.add_session(payload.subject_id, payload.minutes, day=day, note=payload.note)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from None
    return {"id": session_id}


#TIMER
def timer_status(now: datetime | None = None) -> dict:
    now = now or datetime.now()
    started = storage.get_active_timer()
    if started is None:
        return {"running": False}
    seconds = elapsed_seconds(started, now)
    return {
        "running": True,
        "started_at": started.isoformat(),
        "elapsed_seconds": seconds,
        "suggested_minutes": suggested_minutes(seconds),
    }

@app.get("/api/timer", response_model=TimerOut)
def get_timer():
    return timer_status()

@app.post("/api/timer/start", response_model=TimerOut, status_code=201)
def start_timer():
    try:
        storage.start_timer()
    except TimerError as error:
        raise HTTPException(status_code=409, detail=str(error)) from None
    return timer_status()

@app.post("/api/timer/stop", response_model=Created, status_code=201)
def stop_timer(payload: TimerStopIn):
    try:
        session_id = storage.stop_timer(payload.subject_id, payload.minutes, note=payload.note)
    except TimerError as error:
        raise HTTPException(status_code=409, detail=str(error)) from None
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from None
    return {"id": session_id}

@app.delete("/api/timer", status_code=204)
def discard_timer():
    #throw the timer away. Safe to call when nothing is running.
    storage.discard_timer()
    return Response(status_code=204)


#SCREENS
@app.get("/api/today", response_model=TodayOut)
def get_today():
    #eveything the today screen needs
    now = datetime.now()
    sessions = storage.list_sessions()
    today = study_day(now)
    week = last_days(sessions, today, 7)
    return {
        "date": today.isoformat(),
        "minutes_today": minutes_per_day(sessions).get(today, 0),
        "daily_goal": DAILY_GOAL_MINUTES,
        "streak_min_minutes": STREAK_MIN_MINUTES,
        "current_streak": current_streak(sessions, today),
        "best_streak": best_streak(sessions),
        "week": week,
        "week_minutes": sum(day["minutes"] for day in week),
        "subjects": minutes_per_subject(sessions, limit=4),
        "today_sessions": [s for s in sessions if s["date"] == today.isoformat()],
        "timer": timer_status(now),
    }

@app.get("/api/history", response_model=HistoryOut)
def get_history():
    sessions = storage.list_sessions()
    return{
        "session_count": len(sessions),
        "total_minutes": sum(s["minutes"] for s in sessions),
        "days": group_by_day(sessions),
    }

#UI
@app.get("/", include_in_schema=False)
def index():
    return FileResponse(STATIC_DIR / "index.html")

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")