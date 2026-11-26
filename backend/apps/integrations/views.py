from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.courses.models import Course, Lesson
from apps.courses.serializers import CourseSerializer, LessonSerializer
from apps.courses.views import recalculate_course_progress
from .youtube import YouTubeIntegrationError, fetch_youtube_lessons


class YouTubeImportView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        course_id = request.data.get("course_id")
        if not course_id:
            return Response(
                {"detail": "course_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        course = get_object_or_404(Course, pk=course_id, user=request.user)
        url = (request.data.get("url") or course.course_url or "").strip()

        try:
            fetched = fetch_youtube_lessons(url)
        except YouTubeIntegrationError as exc:
            return Response(
                {"detail": str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        existing_video_ids = set(
            course.lessons.exclude(video_id="").values_list("video_id", flat=True)
        )
        next_order = (
            course.lessons.order_by("-order").values_list("order", flat=True).first()
            or 0
        )

        created_lessons = []
        for item in fetched:
            if item["video_id"] and item["video_id"] in existing_video_ids:
                continue
            next_order += 1
            created_lessons.append(
                Lesson(
                    course=course,
                    title=item["title"],
                    video_id=item["video_id"],
                    duration_seconds=item["duration_seconds"],
                    order=next_order,
                )
            )

        if created_lessons:
            Lesson.objects.bulk_create(created_lessons)
            course = recalculate_course_progress(course, request.user)

        return Response(
            {
                "imported_count": len(created_lessons),
                "course": CourseSerializer(course).data,
                "lessons": LessonSerializer(course.lessons.all(), many=True).data,
            },
            status=status.HTTP_200_OK,
        )
