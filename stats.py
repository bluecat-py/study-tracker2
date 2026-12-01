from datetime import date, datetime, timedelta

ROLLOVER_HOUR = 4
STREAK_MIN_MINUTES = 15

def study_day(now: datetime, rollover_hour: int = ROLLOVER_HOUR) -> date:
    return (now - timedelta(hours=rollover_hour)).date()

def minutes_per_day(sessions: list[dict]) -> dict[date, int]:
    totals: dict[date, int] = {}
    for session in sessions:
        day = date.fromisoformat(session["date"])
        totals[day] = totals.get(day, 0) + session["minutes"]
    return totals

def streak_days(sessions: list[dict], min_minutes: int = STREAK_MIN_MINUTES) -> set[date]:
    return {day for day, minutes in minutes_per_day(sessions).items() if minutes >= min_minutes}

def current_streak(
    sessions: list[dict],
    today: date,
    min_minutes: int = STREAK_MIN_MINUTES,
) -> int:
    days = streak_days(sessions, min_minutes)
    day = today if today in days else today - timedelta(days=1)
    streak = 0
    while day in days:
        streak += 1
        day -= timedelta(days=1)
    return streak

def best_streak(sessions: list[dict], min_minutes: int = STREAK_MIN_MINUTES) -> int:
    best = run = 0
    previous = None
    for day in sorted(streak_days(sessions, min_minutes)):
        if previous is not None and day - previous == timedelta(days=1):
            run += 1
        else:
            run = 1
        best = max(best, run)
        previous = day
    return best

#TIMER
def elapsed_seconds(started_at: datetime, now: datetime) -> int:
    return max(0,int((now - started_at).total_seconds()))

def suggested_minutes(seconds: int, max_minutes: int = 1440) -> int:
    return min(max_minutes, max(1, round(seconds/60)))

#SUMMARY
def last_days(sessions: list[dict], today: date, count: int = 7) -> list[dict]:
    totals = minutes_per_day(sessions)
    days = [today - timedelta(days=offset) for offset in range(count -1, -1, -1 )]
    return [{"date": day.isoformat(), "minutes": totals.get(day, 0)} for day in days]

def minutes_per_subject(sessions: list[dict], limit: int | None = None) -> list[dict]:
    totals: dict[str, int] = {}
    for session in sessions:
        totals[session["subject"]] = totals.get(session["subject"], 0) + session["minutes"]
    ranked = sorted(totals.items(), key=lambda item: (-item[1], item[0].lower()))
    if limit is not None:
        ranked = ranked[:limit]
    return [{"subject": name, "minutes": minutes} for name, minutes in ranked]

def group_by_day(sessions: list[dict]) -> list[dict]:
    groups: dict[str, dict] = {}
    for session in sessions:
        group = groups.setdefault(session["date"], {"date": session["date"], "minutes": 0, "sessions": []})
        group["minutes"] += session["minutes"]
        group["sessions"].append(session)
    return sorted(groups.values(), key=lambda group: group["date"], reverse=True)