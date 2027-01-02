"""Tests for storage.py, using a throw-away database file. Run with:

    python3 -m unittest tests.test_storage -v
"""
import tempfile
import unittest
from datetime import date, datetime
from pathlib import Path

import storage
from storage import TimerError


class StorageTestCase(unittest.TestCase):
    def setUp(self):
        # A fresh empty database for every test, deleted afterwards.
        self._folder = tempfile.TemporaryDirectory()
        self._original = storage.DB_FILE
        storage.DB_FILE = Path(self._folder.name) / "test.db"
        storage.init_db()
        self.math = storage.add_subject("Math")

    def tearDown(self):
        storage.DB_FILE = self._original
        self._folder.cleanup()


class SessionTests(StorageTestCase):
    def test_add_and_list(self):
        storage.add_session(self.math, 30, day="2026-11-25", note="Ch. 5")
        [row] = storage.list_sessions()
        self.assertEqual((row["subject"], row["subject_id"], row["minutes"], row["date"]), ("Math", self.math, 30, "2026-11-25"))
        self.assertEqual(row["source"], "manual")

    def test_rejects_bad_minutes(self):
        for bad in (0, -5, 2.5, "10", None, True):
            with self.subTest(minutes=bad), self.assertRaises(ValueError):
                storage.add_session(self.math, bad)

    def test_rejects_bad_date(self):
        with self.assertRaises(ValueError):
            storage.add_session(self.math, 10, day="25/11/2026")

    def test_rejects_unknown_subject(self):
        with self.assertRaises(ValueError):
            storage.add_session(999, 10)

    def test_rejects_unknown_source(self):
        with self.assertRaises(ValueError):
            storage.add_session(self.math, 10, source="magic")

    def test_duplicate_subject_name_ignores_case(self):
        with self.assertRaises(ValueError):
            storage.add_subject("math")


class TimerTests(StorageTestCase):
    def test_no_timer_at_first(self):
        self.assertIsNone(storage.get_active_timer())

    def test_start_then_get(self):
        started = storage.start_timer(datetime(2026, 11, 25, 10, 0, 0, 123))
        self.assertEqual(started, datetime(2026, 11, 25, 10, 0, 0))  # microseconds dropped
        self.assertEqual(storage.get_active_timer(), started)

    def test_cannot_start_twice(self):
        storage.start_timer()
        with self.assertRaises(TimerError):
            storage.start_timer()

    def test_discard(self):
        storage.start_timer()
        self.assertTrue(storage.discard_timer())
        self.assertIsNone(storage.get_active_timer())
        self.assertFalse(storage.discard_timer())  # nothing left to discard

    def test_stop_saves_session_and_clears_timer(self):
        storage.start_timer(datetime(2026, 11, 25, 10, 0, 0))
        session_id = storage.stop_timer(self.math, 25, note="focus")
        self.assertIsNone(storage.get_active_timer())
        [row] = storage.list_sessions()
        self.assertEqual((row["id"], row["minutes"], row["source"], row["note"]), (session_id, 25, "timer", "focus"))
        self.assertEqual(row["date"], "2026-11-25")

    def test_session_gets_the_day_it_started_on(self):
        # Started at 23:50, so it belongs to the 25th even if stopped after 04:00 the next day.
        storage.start_timer(datetime(2026, 11, 25, 23, 50, 0))
        storage.stop_timer(self.math, 30)
        self.assertEqual(storage.list_sessions()[0]["date"], "2026-11-25")

    def test_started_after_midnight_belongs_to_previous_study_day(self):
        storage.start_timer(datetime(2026, 11, 26, 1, 30, 0))
        storage.stop_timer(self.math, 30)
        self.assertEqual(storage.list_sessions()[0]["date"], "2026-11-25")

    def test_stop_without_timer(self):
        with self.assertRaises(TimerError):
            storage.stop_timer(self.math, 10)

    def test_bad_stop_keeps_the_timer_running(self):
        # The whole stop is one transaction: if saving fails, the timer must survive.
        storage.start_timer()
        for bad_subject, bad_minutes in ((999, 10), (self.math, 0)):
            with self.assertRaises(ValueError):
                storage.stop_timer(bad_subject, bad_minutes)
        self.assertIsNotNone(storage.get_active_timer())
        self.assertEqual(storage.list_sessions(), [])


if __name__ == "__main__":
    unittest.main()
