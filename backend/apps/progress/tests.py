from datetime import date

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.courses.models import Course
from .models import LearningSession, Progress

User = get_user_model()


class ProgressAndLearningSessionTests(TestCase):
    def setUp(self):
        self.user_a = User.objects.create_user(
            username="prog_a",
            email="prog_a@example.com",
            password="StrongPassword123!",
        )
        self.user_b = User.objects.create_user(
            username="prog_b",
            email="prog_b@example.com",
            password="StrongPassword123!",
        )
        self.client_a = APIClient()
        self.client_a.force_authenticate(user=self.user_a)
        self.client_b = APIClient()
        self.client_b.force_authenticate(user=self.user_b)

        self.course_a = Course.objects.create(
            user=self.user_a,
            title="User A Course",
            platform="Others",
            course_url="https://example.com/a",
        )
        self.progress_a = Progress.objects.create(
            user=self.user_a, course=self.course_a, progress=40
        )
        self.session_a = LearningSession.objects.create(
            user=self.user_a,
            course=self.course_a,
            duration_minutes=45,
            learning_date=date.today(),
        )

    def test_two_user_isolation_and_linked_course_id_rejection(self):
        # User B cannot read User A's progress or learning session
        self.assertEqual(
            self.client_b.get(f"/api/progress/{self.progress_a.id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.get(
                f"/api/learning-sessions/{self.session_a.id}/"
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.patch(
                f"/api/learning-sessions/{self.session_a.id}/",
                {"duration_minutes": 10},
                format="json",
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.delete(
                f"/api/learning-sessions/{self.session_a.id}/"
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        # User B cannot link User A's course ID in request body
        linked_resp = self.client_b.post(
            "/api/learning-sessions/",
            {
                "course": self.course_a.id,
                "duration_minutes": 25,
                "learning_date": str(date.today()),
            },
            format="json",
        )
        self.assertEqual(linked_resp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_learning_session_negative_and_zero_duration_rejected(self):
        for bad_dur in (0, -15):
            resp = self.client_a.post(
                "/api/learning-sessions/",
                {
                    "course": self.course_a.id,
                    "duration_minutes": bad_dur,
                    "learning_date": str(date.today()),
                },
                format="json",
            )
            self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
