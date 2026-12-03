from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.courses.models import Course
from apps.progress.models import LearningSession
from .models import Goal

User = get_user_model()


class GoalAPITests(TestCase):
    def setUp(self):
        self.user_a = User.objects.create_user(
            username="goal_a",
            email="goal_a@example.com",
            password="StrongPassword123!",
        )
        self.user_b = User.objects.create_user(
            username="goal_b",
            email="goal_b@example.com",
            password="StrongPassword123!",
        )
        self.client_a = APIClient()
        self.client_a.force_authenticate(user=self.user_a)
        self.client_b = APIClient()
        self.client_b.force_authenticate(user=self.user_b)

    def test_goal_validation_dates_and_target_value(self):
        today = date.today()
        bad_dates = self.client_a.post(
            "/api/goals/",
            {
                "title": "Invalid Dates Goal",
                "goal_type": "course_target",
                "target_value": 2,
                "start_date": str(today),
                "end_date": str(today - timedelta(days=1)),
            },
            format="json",
        )
        self.assertEqual(bad_dates.status_code, status.HTTP_400_BAD_REQUEST)

        for bad_target in (0, -3):
            bad_num = self.client_a.post(
                "/api/goals/",
                {
                    "title": "Invalid Target Goal",
                    "goal_type": "course_target",
                    "target_value": bad_target,
                    "start_date": str(today),
                    "end_date": str(today + timedelta(days=7)),
                },
                format="json",
            )
            self.assertEqual(bad_num.status_code, status.HTTP_400_BAD_REQUEST)

    def test_goal_completion_and_user_isolation(self):
        today = date.today()
        create_resp = self.client_a.post(
            "/api/goals/",
            {
                "title": "Complete 1 Course",
                "goal_type": "course_target",
                "target_value": 1,
                "start_date": str(today - timedelta(days=1)),
                "end_date": str(today + timedelta(days=7)),
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        goal_id = create_resp.data["id"]
        self.assertFalse(create_resp.data["is_completed"])

        # User B cannot access User A's goal
        self.assertEqual(
            self.client_b.get(f"/api/goals/{goal_id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.patch(
                f"/api/goals/{goal_id}/", {"title": "Steal"}, format="json"
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.delete(f"/api/goals/{goal_id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # User A completes a course -> goal becomes completed
        Course.objects.create(
            user=self.user_a,
            title="Completed Course",
            platform="Others",
            course_url="https://example.com/done",
            progress=100,
        )
        detail = self.client_a.get(f"/api/goals/{goal_id}/")
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["current_value"], 1)
        self.assertTrue(detail.data["is_completed"])

    def test_daily_learning_goal_tracks_sessions(self):
        today = date.today()
        goal = Goal.objects.create(
            user=self.user_a,
            title="Study 30m today",
            goal_type="daily_learning",
            target_value=30,
            start_date=today - timedelta(days=2),
            end_date=today + timedelta(days=3),
        )
        # Yesterday's session must not count toward today's daily target
        LearningSession.objects.create(
            user=self.user_a,
            duration_minutes=60,
            learning_date=today - timedelta(days=1),
        )
        before_today = self.client_a.get(f"/api/goals/{goal.id}/")
        self.assertEqual(before_today.data["current_value"], 0)
        self.assertFalse(before_today.data["is_completed"])

        # Today's session meets the target
        LearningSession.objects.create(
            user=self.user_a, duration_minutes=35, learning_date=today
        )
        resp = self.client_a.get(f"/api/goals/{goal.id}/")
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["current_value"], 35)
        self.assertTrue(resp.data["is_completed"])

        # Outside date range -> false
        past_goal = Goal.objects.create(
            user=self.user_a,
            title="Old Daily Goal",
            goal_type="daily_learning",
            target_value=10,
            start_date=today - timedelta(days=10),
            end_date=today - timedelta(days=5),
        )
        past_resp = self.client_a.get(f"/api/goals/{past_goal.id}/")
        self.assertEqual(past_resp.data["current_value"], 0)
        self.assertFalse(past_resp.data["is_completed"])
