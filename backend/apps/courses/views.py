from django.db.models import Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from apps.progress.models import LearningSession, Progress
from .models import Course, Lesson
from .serializers import CourseSerializer, LessonSerializer


def recalculate_course_progress(course, user):
    lessons = course.lessons.all()
    total_count = lessons.count()
    if total_count == 0:
        return course

    total_duration = (
        lessons.aggregate(total=Sum("duration_seconds"))["total"] or 0
    )
    if total_duration > 0:
        watched_duration = (
            lessons.filter(is_completed=True).aggregate(
                total=Sum("duration_seconds")
            )["total"]
            or 0
        )
        new_progress = round((watched_duration / total_duration) * 100)
    else:
        completed_count = lessons.filter(is_completed=True).count()
        new_progress = round((completed_count / total_count) * 100)

    if new_progress != course.progress:
        course.progress = new_progress
        course.save()
        Progress.objects.create(
            user=user,
            course=course,
            progress=course.progress,
        )
    return course


class CourseViewSet(viewsets.ModelViewSet):
    serializer_class = CourseSerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ["platform", "status"]
    search_fields = ["title", "description"]
    ordering_fields = ["created_at", "progress", "title"]
    ordering = ["-created_at"]

    def get_queryset(self):
        return Course.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        course = serializer.save(user=self.request.user)

        Progress.objects.create(
            user=self.request.user,
            course=course,
            progress=course.progress,
        )

    def perform_update(self, serializer):
        previous_progress = self.get_object().progress

        course = serializer.save()

        if course.progress != previous_progress:
            Progress.objects.create(
                user=self.request.user,
                course=course,
                progress=course.progress,
            )

    @action(detail=True, methods=["get", "post"], url_path="lessons")
    def lessons(self, request, pk=None):
        course = self.get_object()
        if request.method == "GET":
            serializer = LessonSerializer(course.lessons.all(), many=True)
            return Response(serializer.data)

        serializer = LessonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        lesson = serializer.save(course=course)
        course = recalculate_course_progress(course, request.user)
        return Response(
            {
                "lesson": LessonSerializer(lesson).data,
                "course": CourseSerializer(course).data,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(
        detail=True,
        methods=["patch", "delete"],
        url_path=r"lessons/(?P<lesson_id>\d+)",
    )
    def lesson_detail(self, request, pk=None, lesson_id=None):
        course = self.get_object()
        lesson = get_object_or_404(Lesson, pk=lesson_id, course=course)

        if request.method == "DELETE":
            lesson.delete()
            course = recalculate_course_progress(course, request.user)
            return Response(
                {"course": CourseSerializer(course).data},
                status=status.HTTP_200_OK,
            )

        was_completed = lesson.is_completed
        serializer = LessonSerializer(lesson, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        lesson = serializer.save()

        logged_minutes = 0
        if not was_completed and lesson.is_completed and lesson.duration_seconds > 0:
            logged_minutes = max(1, round(lesson.duration_seconds / 60))
            LearningSession.objects.create(
                user=request.user,
                course=course,
                duration_minutes=logged_minutes,
                learning_date=timezone.localdate(),
                notes=f"Completed lesson: {lesson.title}",
            )

        course = recalculate_course_progress(course, request.user)
        return Response(
            {
                "lesson": LessonSerializer(lesson).data,
                "course": CourseSerializer(course).data,
                "logged_minutes": logged_minutes,
            }
        )
