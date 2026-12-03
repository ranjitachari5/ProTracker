from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.courses.models import Course, Lesson
from apps.progress.models import LearningSession
from apps.integrations.youtube import (
    YouTubeIntegrationError,
    parse_iso8601_duration,
    parse_youtube_url,
)

User = get_user_model()


class YouTubeHelpersTests(TestCase):
    def test_parse_playlist_url(self):
        result = parse_youtube_url(
            "https://www.youtube.com/playlist?list=PL1234567890"
        )
        self.assertEqual(result, {"type": "playlist", "id": "PL1234567890"})

    def test_parse_video_url(self):
        result = parse_youtube_url("https://youtu.be/dQw4w9WgXcQ")
        self.assertEqual(result, {"type": "video", "id": "dQw4w9WgXcQ"})

    def test_parse_invalid_url_raises(self):
        with self.assertRaises(YouTubeIntegrationError):
            parse_youtube_url("https://example.com/course")

    def test_parse_iso8601_duration(self):
        self.assertEqual(parse_iso8601_duration("PT1H2M3S"), 3723)
        self.assertEqual(parse_iso8601_duration("PT15M"), 900)
        self.assertEqual(parse_iso8601_duration("PT45S"), 45)


class YouTubeImportAndLessonProgressTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="yt_tester",
            email="yt@example.com",
            password="StrongPassword123!",
        )
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)
        self.course = Course.objects.create(
            user=self.user,
            title="YouTube Django Course",
            platform="Youtube",
            course_url="https://www.youtube.com/playlist?list=PLtest123",
        )

    @patch("apps.integrations.views.fetch_youtube_lessons")
    def test_import_youtube_lessons_and_recalculate_progress(self, mock_fetch):
        mock_fetch.return_value = [
            {
                "video_id": "vid1",
                "title": "Intro",
                "duration_seconds": 120,
                "order": 1,
            },
            {
                "video_id": "vid2",
                "title": "Models",
                "duration_seconds": 300,
                "order": 2,
            },
        ]

        resp = self.client.post(
            "/api/integrations/youtube/import/",
            {"course_id": self.course.id},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["imported_count"], 2)
        self.assertEqual(Lesson.objects.filter(course=self.course).count(), 2)

        first_lesson = Lesson.objects.get(course=self.course, video_id="vid1")
        toggle_resp = self.client.patch(
            f"/api/courses/{self.course.id}/lessons/{first_lesson.id}/",
            {"is_completed": True},
            format="json",
        )
        self.assertEqual(toggle_resp.status_code, status.HTTP_200_OK)
        # Duration-weighted: 120 / (120 + 300) = 29%
        self.assertEqual(toggle_resp.data["course"]["progress"], 29)
        self.assertEqual(toggle_resp.data["course"]["total_duration_seconds"], 420)
        self.assertEqual(toggle_resp.data["course"]["watched_duration_seconds"], 120)
        self.assertEqual(toggle_resp.data["course"]["status"], "in_progress")
        self.assertEqual(toggle_resp.data["logged_minutes"], 2)
        self.assertEqual(
            LearningSession.objects.filter(
                user=self.user, course=self.course
            ).count(),
            1,
        )

        # Re-importing the same playlist should not create duplicate lessons
        second_resp = self.client.post(
            "/api/integrations/youtube/import/",
            {"course_id": self.course.id},
            format="json",
        )
        self.assertEqual(second_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(second_resp.data["imported_count"], 0)
        self.assertEqual(Lesson.objects.filter(course=self.course).count(), 2)

        # Another user cannot import YouTube lessons into User A's course
        other = User.objects.create_user(
            username="yt_other",
            email="yt_other@example.com",
            password="StrongPassword123!",
        )
        other_client = APIClient()
        other_client.force_authenticate(user=other)
        idor_resp = other_client.post(
            "/api/integrations/youtube/import/",
            {"course_id": self.course.id},
            format="json",
        )
        self.assertEqual(idor_resp.status_code, status.HTTP_404_NOT_FOUND)
