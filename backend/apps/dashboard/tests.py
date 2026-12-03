from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.courses.models import Course
from apps.internships.models import Internship
from apps.projects.models import Project

User = get_user_model()


class DashboardAPITests(TestCase):
    def setUp(self):
        self.user_a = User.objects.create_user(
            username="dash_a",
            email="dash_a@example.com",
            password="StrongPassword123!",
        )
        self.user_b = User.objects.create_user(
            username="dash_b",
            email="dash_b@example.com",
            password="StrongPassword123!",
        )
        self.client_a = APIClient()
        self.client_a.force_authenticate(user=self.user_a)

        Course.objects.create(
            user=self.user_a,
            title="Course A",
            platform="Others",
            course_url="https://example.com/a",
            progress=100,
        )
        Course.objects.create(
            user=self.user_b,
            title="Course B",
            platform="Others",
            course_url="https://example.com/b",
            progress=50,
        )
        Project.objects.create(
            user=self.user_a, title="Project A", status="in_progress", progress=60
        )
        Project.objects.create(
            user=self.user_b, title="Project B", status="completed", progress=100
        )
        Internship.objects.create(
            user=self.user_a,
            company_name="Company A",
            role="SWE Intern",
            status="interview_scheduled",
        )
        Internship.objects.create(
            user=self.user_b,
            company_name="Company B",
            role="SWE Intern",
            status="selected",
        )

    def test_dashboard_stats_and_analytics_scoped_to_authenticated_user(self):
        stats_resp = self.client_a.get("/api/dashboard/")
        self.assertEqual(stats_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(stats_resp.data["total_courses"], 1)
        self.assertEqual(stats_resp.data["completed_courses"], 1)
        self.assertEqual(stats_resp.data["projects"]["total_projects"], 1)
        self.assertEqual(stats_resp.data["projects"]["in_progress_projects"], 1)
        self.assertEqual(stats_resp.data["internships"]["total_applications"], 1)
        self.assertEqual(stats_resp.data["internships"]["interview_scheduled"], 1)

        analytics_resp = self.client_a.get("/api/dashboard/analytics/")
        self.assertEqual(analytics_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(analytics_resp.data["course_progress"]), 1)
        self.assertEqual(len(analytics_resp.data["recent_projects"]), 1)
        self.assertEqual(len(analytics_resp.data["recent_internships"]), 1)
