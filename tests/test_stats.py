"""Tests for stats.py. Run from the project folder with:

    python3 -m unittest tests.test_stats -v
"""
import unittest
from datetime import date, datetime

from stats import (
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


def s(day: str, minutes: int) -> dict:
    """Shortcut for building a fake session."""
    return {"date": day, "minutes": minutes}


class StudyDayTests(unittest.TestCase):
    def test_afternoon_is_same_day(self):
        self.assertEqual(study_day(datetime(2026, 11, 25, 15, 0)), date(2026, 11, 25))

    def test_just_before_rollover_is_previous_day(self):
        self.assertEqual(study_day(datetime(2026, 11, 25, 3, 59)), date(2026, 11, 24))

    def test_exactly_at_rollover_is_new_day(self):
        self.assertEqual(study_day(datetime(2026, 11, 25, 4, 0)), date(2026, 11, 25))

    def test_after_midnight_belongs_to_previous_day(self):
        self.assertEqual(study_day(datetime(2026, 11, 25, 0, 30)), date(2026, 11, 24))

    def test_late_night_is_same_day(self):
        self.assertEqual(study_day(datetime(2026, 11, 25, 23, 59)), date(2026, 11, 25))

    def test_month_boundary(self):
        self.assertEqual(study_day(datetime(2026, 12, 1, 2, 0)), date(2026, 11, 30))


class MinutesPerDayTests(unittest.TestCase):
    def test_empty(self):
        self.assertEqual(minutes_per_day([]), {})

    def test_sums_sessions_on_same_day(self):
        result = minutes_per_day([s("2026-11-25", 20), s("2026-11-25", 25), s("2026-11-24", 5)])
        self.assertEqual(result, {date(2026, 11, 25): 45, date(2026, 11, 24): 5})


class CurrentStreakTests(unittest.TestCase):
    today = date(2026, 11, 25)

    def test_no_sessions(self):
        self.assertEqual(current_streak([], self.today), 0)

    def test_three_days_ending_today(self):
        sessions = [s("2026-11-25", 30), s("2026-11-24", 30), s("2026-11-23", 30)]
        self.assertEqual(current_streak(sessions, self.today), 3)

    def test_today_not_studied_yet_keeps_streak_alive(self):
        sessions = [s("2026-11-24", 30), s("2026-11-23", 30)]
        self.assertEqual(current_streak(sessions, self.today), 2)

    def test_missed_yesterday_resets(self):
        sessions = [s("2026-11-23", 30), s("2026-11-22", 30)]
        self.assertEqual(current_streak(sessions, self.today), 0)

    def test_gap_stops_the_count(self):
        sessions = [s("2026-11-25", 30), s("2026-11-24", 30), s("2026-11-22", 30)]
        self.assertEqual(current_streak(sessions, self.today), 2)

    def test_fourteen_minutes_does_not_count(self):
        self.assertEqual(current_streak([s("2026-11-25", 14)], self.today), 0)

    def test_fifteen_minutes_counts(self):
        self.assertEqual(current_streak([s("2026-11-25", 15)], self.today), 1)
        
    def test_short_sessions_add_up_within_a_day(self):
        sessions = [s("2026-11-25", 8), s("2026-11-25", 7)]
        self.assertEqual(current_streak(sessions, self.today), 1)

    def test_today_below_threshold_falls_back_to_yesterday(self):
        sessions = [s("2026-11-25", 3), s("2026-11-24", 30)]
        self.assertEqual(current_streak(sessions, self.today), 1)

    def test_custom_threshold(self):
        sessions = [s("2026-11-25", 20)]
        self.assertEqual(current_streak(sessions, self.today, min_minutes=30), 0)


class BestStreakTests(unittest.TestCase):
    def test_no_sessions(self):
        self.assertEqual(best_streak([]), 0)

    def test_single_day(self):
        self.assertEqual(best_streak([s("2026-11-25", 30)]), 1)

    def test_picks_the_longest_run(self):
        sessions = [
            s("2026-11-01", 30), s("2026-11-02", 30),
            s("2026-11-10", 30), s("2026-11-11", 30), s("2026-11-12", 30),
            s("2026-11-20", 30),
        ]
        self.assertEqual(best_streak(sessions), 3)

    def test_ignores_days_under_threshold(self):
        sessions = [s("2026-11-01", 30), s("2026-11-02", 5), s("2026-11-03", 30)]
        self.assertEqual(best_streak(sessions), 1)

    def test_unsorted_input(self):
        sessions = [s("2026-11-03", 30), s("2026-11-01", 30), s("2026-11-02", 30)]
        self.assertEqual(best_streak(sessions), 3)

    def test_best_is_at_least_current(self):
        sessions = [s("2026-11-25", 30), s("2026-11-24", 30)]
        self.assertGreaterEqual(best_streak(sessions), current_streak(sessions, date(2026, 11, 25)))


class ElapsedTests(unittest.TestCase):
    def test_counts_whole_seconds(self):
        start = datetime(2026, 11, 25, 10, 0, 0)
        self.assertEqual(elapsed_seconds(start, datetime(2026, 11, 25, 10, 1, 30, 900000)), 90)

    def test_clock_moved_back_is_zero(self):
        start = datetime(2026, 11, 25, 10, 0, 0)
        self.assertEqual(elapsed_seconds(start, datetime(2026, 11, 25, 9, 0, 0)), 0)


class SuggestedMinutesTests(unittest.TestCase):
    def test_rounds_to_nearest_minute(self):
        self.assertEqual(suggested_minutes(25 * 60 + 29), 25)
        self.assertEqual(suggested_minutes(25 * 60 + 31), 26)

    def test_at_least_one_minute(self):
        self.assertEqual(suggested_minutes(0), 1)
        self.assertEqual(suggested_minutes(10), 1)

    def test_capped_at_a_day(self):
        self.assertEqual(suggested_minutes(30 * 3600), 1440)


class LastDaysTests(unittest.TestCase):
    def test_fills_gaps_and_is_oldest_first(self):
        result = last_days([s("2026-11-25", 30), s("2026-11-23", 20), s("2026-11-23", 5)], date(2026, 11, 25), 3)
        self.assertEqual(
            result,
            [
                {"date": "2026-11-23", "minutes": 25},
                {"date": "2026-11-24", "minutes": 0},
                {"date": "2026-11-25", "minutes": 30},
            ],
        )

    def test_ignores_days_outside_the_window(self):
        result = last_days([s("2026-11-01", 99)], date(2026, 11, 25), 7)
        self.assertEqual(sum(day["minutes"] for day in result), 0)
        self.assertEqual(len(result), 7)


class MinutesPerSubjectTests(unittest.TestCase):
    def sessions(self):
        return [
            {"subject": "Math", "minutes": 30},
            {"subject": "Physics", "minutes": 50},
            {"subject": "Math", "minutes": 30},
            {"subject": "Art", "minutes": 60},
        ]

    def test_biggest_first_ties_by_name(self):
        result = minutes_per_subject(self.sessions())
        self.assertEqual([r["subject"] for r in result], ["Art", "Math", "Physics"])  # Art and Math tie on 60
        self.assertEqual(result[1]["minutes"], 60)

    def test_limit(self):
        self.assertEqual(len(minutes_per_subject(self.sessions(), limit=2)), 2)

    def test_empty(self):
        self.assertEqual(minutes_per_subject([]), [])


class GroupByDayTests(unittest.TestCase):
    def test_groups_totals_and_newest_first(self):
        sessions = [
            {"date": "2026-11-25", "minutes": 20, "id": 3},
            {"date": "2026-11-24", "minutes": 45, "id": 2},
            {"date": "2026-11-25", "minutes": 10, "id": 1},
        ]
        groups = group_by_day(sessions)
        self.assertEqual([g["date"] for g in groups], ["2026-11-25", "2026-11-24"])
        self.assertEqual(groups[0]["minutes"], 30)
        self.assertEqual([x["id"] for x in groups[0]["sessions"]], [3, 1])  # order inside a day is kept

    def test_empty(self):
        self.assertEqual(group_by_day([]), [])


if __name__ == "__main__":
    unittest.main()
