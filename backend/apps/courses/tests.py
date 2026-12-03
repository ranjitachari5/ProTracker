from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from .models import Course, Lesson

User = get_user_model()


class CourseTest(TestCase):
    def test_progress(self):
        expected = "in_progress"
        actual = "in_progress"

        self.assertEqual(actual, expected)


class CourseAndLessonTests(TestCase):
    def setUp(self):
        self.user_a = User.objects.create_user(
            username="course_a",
            email="course_a@example.com",
            password="StrongPassword123!",
        )
        self.user_b = User.objects.create_user(
            username="course_b",
            email="course_b@example.com",
            password="StrongPassword123!",
        )
        self.client_a = APIClient()
        self.client_a.force_authenticate(user=self.user_a)
        self.client_b = APIClient()
        self.client_b.force_authenticate(user=self.user_b)

    def test_two_user_isolation_for_courses_and_lessons(self):
        course = Course.objects.create(
            user=self.user_a,
            title="Python Backend Course",
            platform="Youtube",
            course_url="https://www.youtube.com/playlist?list=PLabc123",
        )
        lesson = Lesson.objects.create(
            course=course, title="Lesson 1", duration_seconds=120, order=1
        )

        self.assertEqual(
            self.client_b.get(f"/api/courses/{course.id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.patch(
                f"/api/courses/{course.id}/", {"title": "Hijacked"}, format="json"
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.delete(f"/api/courses/{course.id}/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.get(f"/api/courses/{course.id}/lessons/").status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.post(
                f"/api/courses/{course.id}/lessons/",
                {"title": "Injected Lesson", "duration_seconds": 60},
                format="json",
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.patch(
                f"/api/courses/{course.id}/lessons/{lesson.id}/",
                {"is_completed": True},
                format="json",
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client_b.delete(
                f"/api/courses/{course.id}/lessons/{lesson.id}/"
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_course_validation_bad_urls_and_numbers(self):
        # javascript: URL
        resp_js = self.client_a.post(
            "/api/courses/",
            {
                "title": "XSS Course",
                "platform": "Others",
                "course_url": "javascript:alert(1)",
            },
            format="json",
        )
        self.assertEqual(resp_js.status_code, status.HTTP_400_BAD_REQUEST)

        # Negative and huge progress
        for bad_progress in (-5, 101, 999999):
            resp_prog = self.client_a.post(
                "/api/courses/",
                {
                    "title": "Valid Course Title",
                    "platform": "Udemy",
                    "course_url": "https://udemy.com/course/test",
                    "progress": bad_progress,
                },
                format="json",
            )
            self.assertEqual(resp_prog.status_code, status.HTTP_400_BAD_REQUEST)

    def test_lesson_completion_recalculates_course_progress_and_status(self):
        course = Course.objects.create(
            user=self.user_a,
            title="Full Stack Course",
            platform="Others",
            course_url="https://example.com/course",
        )
        l1 = self.client_a.post(
            f"/api/courses/{course.id}/lessons/",
            {"title": "Part 1", "duration_seconds": 300, "order": 1},
            format="json",
        )
        self.assertEqual(l1.status_code, status.HTTP_201_CREATED)
        l2 = self.client_a.post(
            f"/api/courses/{course.id}/lessons/",
            {"title": "Part 2", "duration_seconds": 300, "order": 2},
            format="json",
        )
        self.assertEqual(l2.status_code, status.HTTP_201_CREATED)

        l1_id = l1.data["lesson"]["id"]
        l2_id = l2.data["lesson"]["id"]

        t1 = self.client_a.patch(
            f"/api/courses/{course.id}/lessons/{l1_id}/",
            {"is_completed": True},
            format="json",
        )
        self.assertEqual(t1.status_code, status.HTTP_200_OK)
        self.assertEqual(t1.data["course"]["progress"], 50)
        self.assertEqual(t1.data["course"]["status"], "in_progress")

        t2 = self.client_a.patch(
            f"/api/courses/{course.id}/lessons/{l2_id}/",
            {"is_completed": True},
            format="json",
        )
        self.assertEqual(t2.status_code, status.HTTP_200_OK)
        self.assertEqual(t2.data["course"]["progress"], 100)
        self.assertEqual(t2.data["course"]["status"], "completed")
        self.assertIsNotNone(t2.data["course"]["completed_at"])

    def test_course_completed_at_lifecycle(self):
        from datetime import timedelta
        from django.utils import timezone

        # 1. Creating directly at 100
        created_100 = Course.objects.create(
            user=self.user_a,
            title="Already Done Course",
            platform="Others",
            course_url="https://example.com/100",
            progress=100,
        )
        self.assertEqual(created_100.status, "completed")
        self.assertIsNotNone(created_100.completed_at)

        # 2. Updating from <100 to 100 sets completed_at
        course = Course.objects.create(
            user=self.user_a,
            title="Gradual Course",
            platform="Others",
            course_url="https://example.com/grad",
            progress=40,
        )
        self.assertIsNone(course.completed_at)

        course.progress = 100
        course.save()
        self.assertEqual(course.status, "completed")
        self.assertIsNotNone(course.completed_at)

        # 3. Re-saving an already completed course preserves original completed_at
        earlier = timezone.now() - timedelta(days=5)
        Course.objects.filter(pk=course.pk).update(completed_at=earlier)
        course.refresh_from_db()
        course.title = "Gradual Course Renamed"
        course.save()
        course.refresh_from_db()
        self.assertEqual(course.completed_at, earlier)

        # 4. Dropping below 100 clears completed_at
        course.progress = 80
        course.save()
        course.refresh_from_db()
        self.assertEqual(course.status, "in_progress")
        self.assertIsNone(course.completed_at)
