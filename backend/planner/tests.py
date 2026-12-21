from datetime import date

from django.test import SimpleTestCase
from rest_framework.test import APIRequestFactory

from planner.engine import ReadingGoal, ReadingSession, forecast_completion
from planner.views import ForecastView


class ForecastCompletionTests(SimpleTestCase):
    def setUp(self):
        self.today = date(2026, 12, 22)
        self.sessions = [
            ReadingSession(5, 30, date(2026, 12, 19)),
            ReadingSession(4, 30, date(2026, 12, 20)),
            ReadingSession(10, 30, date(2026, 12, 21)),
        ]

    def test_time_goal_projects_using_recent_weighted_pace_and_selected_days(self):
        result = forecast_completion(
            total_units=100,
            completed_units=23,
            sessions=self.sessions,
            goal=ReadingGoal(
                mode="minutes_per_day",
                minutes_per_day=30,
                study_days=(0, 1, 2, 3, 4, 5, 6),
            ),
            today=self.today,
        )

        self.assertEqual(result["remaining_units"], 77)
        self.assertEqual(result["units_per_active_minute"], 0.2389)
        self.assertEqual(result["estimated_completion_date"], "2027-01-01")

    def test_units_per_day_goal_does_not_require_reading_history(self):
        result = forecast_completion(
            total_units=30,
            completed_units=5,
            sessions=[],
            goal=ReadingGoal(
                mode="units_per_day",
                units_per_day=5,
                study_days=(0, 1, 2, 3, 4, 5, 6),
            ),
            today=self.today,
        )

        self.assertEqual(result["estimated_completion_date"], "2026-12-26")
        self.assertFalse(result["needs_reading_history"])

    def test_finish_by_goal_reports_required_minutes_at_observed_pace(self):
        result = forecast_completion(
            total_units=100,
            completed_units=20,
            sessions=self.sessions,
            goal=ReadingGoal(
                mode="finish_by",
                minutes_per_day=30,
                target_date=date(2027, 1, 1),
                study_days=(0, 1, 2, 3, 4),
            ),
            today=self.today,
        )

        self.assertEqual(result["estimated_completion_date"], "2027-01-01")
        self.assertGreater(result["required_minutes_per_study_day"], 30)
        self.assertFalse(result["can_meet_target"])

    def test_invalid_progress_is_rejected(self):
        with self.assertRaises(ValueError):
            forecast_completion(
                total_units=10,
                completed_units=11,
                sessions=[],
                goal=ReadingGoal(
                    mode="minutes_per_day",
                    minutes_per_day=30,
                    study_days=(0, 1, 2, 3, 4, 5, 6),
                ),
                today=self.today,
            )

    def test_future_reading_sessions_are_rejected(self):
        with self.assertRaises(ValueError):
            forecast_completion(
                total_units=20,
                completed_units=1,
                sessions=[ReadingSession(5, 20, date(2026, 12, 23))],
                goal=ReadingGoal(
                    mode="minutes_per_day",
                    minutes_per_day=30,
                    study_days=(0, 1, 2, 3, 4, 5, 6),
                ),
                today=self.today,
            )


class ForecastApiTests(SimpleTestCase):
    def test_forecast_api_returns_validated_estimate(self):
        request = APIRequestFactory().post(
            "/api/v1/planner/forecast/",
            {
                "unit": "pages",
                "total_units": 100,
                "completed_units": 20,
                "today": "2026-12-22",
                "sessions": [
                    {
                        "units_read": 10,
                        "active_minutes": 30,
                        "occurred_on": "2026-12-21",
                    }
                ],
                "goal_mode": "minutes_per_day",
                "minutes_per_day": 30,
                "study_days": [0, 1, 2, 3, 4, 5, 6],
            },
            format="json",
        )

        response = ForecastView.as_view()(request)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["unit"], "pages")
        self.assertEqual(response.data["estimated_completion_date"], "2026-12-29")

    def test_api_rejects_progress_above_total(self):
        request = APIRequestFactory().post(
            "/api/v1/planner/forecast/",
            {
                "unit": "pages",
                "total_units": 10,
                "completed_units": 12,
                "today": "2026-12-22",
                "sessions": [],
                "goal_mode": "units_per_day",
                "units_per_day": 1,
                "study_days": [0, 1, 2, 3, 4, 5, 6],
            },
            format="json",
        )
        response = ForecastView.as_view()(request)

        self.assertEqual(response.status_code, 400)
