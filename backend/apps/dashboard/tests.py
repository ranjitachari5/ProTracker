from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APIClient

from apps.courses.models import Course
from apps.internships.models import Internship
from apps.progress.models import Progress
from apps.projects.models import Project

User = get_user_model()


@override_settings(
    CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
)
class DashboardAPITests(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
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
        self.client_b = APIClient()
        self.client_b.force_authenticate(user=self.user_b)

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

    @override_settings(USE_CACHE=True)
    def test_dashboard_cache_hit_and_per_user_isolation(self):
        miss_a_stats = self.client_a.get("/api/dashboard/")
        miss_a_analytics = self.client_a.get("/api/dashboard/analytics/")
        miss_b_stats = self.client_b.get("/api/dashboard/")
        miss_b_analytics = self.client_b.get("/api/dashboard/analytics/")

        self.assertEqual(miss_a_stats.data["overall_progress"], 100)
        self.assertEqual(miss_b_stats.data["overall_progress"], 50)
        self.assertEqual(
            miss_a_analytics.data["course_progress"][0]["title"], "Course A"
        )
        self.assertEqual(
            miss_b_analytics.data["course_progress"][0]["title"], "Course B"
        )

        with self.assertNumQueries(0):
            hit_a_stats = self.client_a.get("/api/dashboard/")
            hit_a_analytics = self.client_a.get("/api/dashboard/analytics/")
            hit_b_stats = self.client_b.get("/api/dashboard/")
            hit_b_analytics = self.client_b.get("/api/dashboard/analytics/")

        self.assertEqual(hit_a_stats.data, miss_a_stats.data)
        self.assertEqual(hit_a_analytics.data, miss_a_analytics.data)
        self.assertEqual(hit_b_stats.data, miss_b_stats.data)
        self.assertEqual(hit_b_analytics.data, miss_b_analytics.data)

    @override_settings(USE_CACHE=True)
    def test_writes_invalidate_only_owner_cache_and_prevent_stale_data(self):
        self.client_a.get("/api/dashboard/")
        self.client_a.get("/api/dashboard/analytics/")
        self.client_b.get("/api/dashboard/")
        self.client_b.get("/api/dashboard/analytics/")

        new_course = Course.objects.create(
            user=self.user_a,
            title="Course A2",
            platform="Udemy",
            course_url="https://example.com/a2",
            progress=0,
        )
        with self.assertNumQueries(0):
            self.client_b.get("/api/dashboard/")
            self.client_b.get("/api/dashboard/analytics/")

        stats_after_course = self.client_a.get("/api/dashboard/")
        analytics_after_course = self.client_a.get("/api/dashboard/analytics/")
        self.assertEqual(stats_after_course.data["total_courses"], 2)
        self.assertEqual(len(analytics_after_course.data["course_progress"]), 2)

        project_a = Project.objects.get(user=self.user_a)
        project_a.status = "completed"
        project_a.progress = 100
        project_a.save()
        stats_after_project = self.client_a.get("/api/dashboard/")
        self.assertEqual(stats_after_project.data["projects"]["completed_projects"], 1)

        Internship.objects.filter(user=self.user_a).first().delete()
        stats_after_internship = self.client_a.get("/api/dashboard/")
        self.assertEqual(
            stats_after_internship.data["internships"]["total_applications"], 0
        )

        self.client_a.get("/api/dashboard/analytics/")
        Progress.objects.create(user=self.user_a, course=new_course, progress=40)
        analytics_after_progress = self.client_a.get("/api/dashboard/analytics/")
        self.assertGreaterEqual(len(analytics_after_progress.data["history"]), 1)

    @override_settings(USE_CACHE=False)
    def test_use_cache_false_bypasses_dashboard_cache(self):
        self.client_a.get("/api/dashboard/")
        with self.assertNumQueries(3):
            self.client_a.get("/api/dashboard/")
        self.client_a.get("/api/dashboard/analytics/")
        with self.assertNumQueries(6):
            self.client_a.get("/api/dashboard/analytics/")
