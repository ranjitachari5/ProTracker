    
from django.db.models import Avg, Count, Q
from django.db.models.functions import TruncDate

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated

from apps.courses.models import Course
from apps.internships.models import Internship
from apps.progress.models import Progress
from apps.projects.models import Project

from .cache import (
    analytics_cache_key,
    get_cached_payload,
    set_cached_payload,
    stats_cache_key,
)


class DashboardStatsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        key = stats_cache_key(request.user.id)
        cached = get_cached_payload(key)
        if cached is not None:
            return Response(cached)

        stats = Course.objects.filter(
            user=request.user
        ).aggregate(
            total_courses=Count("id"),
            completed_courses=Count(
                "id",
                filter=Q(status="completed")
            ),
            in_progress_courses=Count(
                "id",
                filter=Q(status="in_progress")
            ),
            not_started_courses=Count(
                "id",
                filter=Q(status="not_started")
            ),
            overall_progress=Avg("progress"),
        )

        stats["overall_progress"] = round(
            stats["overall_progress"] or 0
        )

        project_stats = Project.objects.filter(user=request.user).aggregate(
            total_projects=Count("id"),
            not_started_projects=Count("id", filter=Q(status="not_started")),
            in_progress_projects=Count("id", filter=Q(status="in_progress")),
            completed_projects=Count("id", filter=Q(status="completed")),
            overall_progress=Avg("progress"),
        )
        project_stats["overall_progress"] = round(
            project_stats["overall_progress"] or 0
        )

        internship_stats = Internship.objects.filter(user=request.user).aggregate(
            total_applications=Count("id"),
            applied=Count("id", filter=Q(status="applied")),
            interview_scheduled=Count("id", filter=Q(status="interview_scheduled")),
            selected=Count("id", filter=Q(status="selected")),
            rejected=Count("id", filter=Q(status="rejected")),
        )

        stats["projects"] = project_stats
        stats["internships"] = internship_stats

        set_cached_payload(key, stats)
        return Response(stats)


class CourseAnalyticsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        key = analytics_cache_key(request.user.id)
        cached = get_cached_payload(key)
        if cached is not None:
            return Response(cached)

        courses = Course.objects.filter(user=request.user)

        # Course distribution
        distribution = courses.aggregate(
            completed=Count("id", filter=Q(status="completed")),
            in_progress=Count("id", filter=Q(status="in_progress")),
            not_started=Count("id", filter=Q(status="not_started")),
        )

        # Individual course progress
        course_progress = list(
            courses.values(
                "id",
                "title",
                "platform",
                "progress",
                "status",
            ).order_by("-created_at")
        )

        # Historical progress grouped by date
        history = list(
            Progress.objects.filter(user=request.user)
            .annotate(date=TruncDate("recorded_at"))
            .values("date")
            .annotate(
                average_progress=Avg("progress"),
                updates=Count("id"),
            )
            .order_by("date")
        )

        # Convert dates into JSON-friendly strings
        for item in history:
            item["date"] = item["date"].isoformat()

        overall_progress = courses.aggregate(
            average=Avg("progress")
        )["average"] or 0

        recent_projects = list(
            Project.objects.filter(user=request.user)
            .values(
                "id",
                "title",
                "status",
                "progress",
                "technologies",
                "github_url",
                "live_url",
                "updated_at",
            )
            .order_by("-updated_at")[:5]
        )

        recent_internships = list(
            Internship.objects.filter(user=request.user)
            .values(
                "id",
                "company_name",
                "role",
                "status",
                "company_website",
                "updated_at",
            )
            .order_by("-updated_at")[:5]
        )

        payload = {
            "distribution": distribution,
            "course_progress": course_progress,
            "history": history,
            "overall_progress": round(overall_progress),
            "recent_projects": recent_projects,
            "recent_internships": recent_internships,
        }
        set_cached_payload(key, payload)
        return Response(payload)
