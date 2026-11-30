import datetime as dt

from pydantic import BaseModel, ConfigDict, Field

#INCOMING
class SubjectIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=60)

class SessionIn(BaseModel):
    subject_id: int
    minutes: int = Field(gt=0, le=1440)
    date: dt.date | None = None
    note: str | None = Field(default=None, max_length=500)

class TimerStopIn(BaseModel):
    #what the stop dialog sends
    subject_id: int
    minutes: int = Field(gt=0, le=1440)
    note: str | None = Field(default=None, max_length=500)

#OUTGOING
class SubjectOut(BaseModel):
    id: int
    name: str
    archived: bool

class SessionOut(BaseModel):
    id: int
    subject_id: int
    subject: str
    minutes: int
    date: str
    source: str
    note: str | None

class Created(BaseModel):
    id: int

class TimerOut(BaseModel):
    running: bool
    started_at: str | None = None
    elapsed_seconds: int = 0 #the browser counts up from this
    suggested_minutes: int | None = None

class DayTotal(BaseModel):
    date: str
    minutes: int

class SubjectTotal(BaseModel):
    subject: str
    minutes: int

class DayGroup(BaseModel):
    date: str
    minutes: int
    sessions: list[SessionOut]

class TodayOut(BaseModel):
    date: str
    minutes_today: int
    daily_goal: int
    streak_min_minutes: int
    current_streak: int
    best_streak: int
    week: list[DayTotal]               #last 7 days, oldest first
    week_minutes: int
    subjects: list[SubjectTotal]    #top subjects oat
    today_sessions: list[SessionOut]
    timer: TimerOut

class HistoryOut(BaseModel):
    session_count: int
    total_minutes: int
    days: list[DayGroup]  #newest day first
