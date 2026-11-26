from django.db.models import Sum
from rest_framework import serializers
from .models import Course, Lesson


class LessonSerializer(serializers.ModelSerializer):
    class Meta:
        model = Lesson
        fields = [
            "id",
            "course",
            "title",
            "video_id",
            "duration_seconds",
            "order",
            "is_completed",
            "created_at",
        ]
        read_only_fields = ["id", "course", "created_at"]


class CourseSerializer(serializers.ModelSerializer):
    lesson_count = serializers.IntegerField(
        source="lessons.count",
        read_only=True,
    )
    total_duration_seconds = serializers.SerializerMethodField()
    watched_duration_seconds = serializers.SerializerMethodField()

    class Meta:
        model = Course
        fields = [
            "id",
            "title",
            "description",
            "platform",
            "course_url",
            "progress",
            "status",
            "lesson_count",
            "total_duration_seconds",
            "watched_duration_seconds",
            "created_at",
            "completed_at",
        ]

        read_only_fields = [
            "id",
            "status",
            "lesson_count",
            "total_duration_seconds",
            "watched_duration_seconds",
            "created_at",
            "completed_at",
        ]

    def get_total_duration_seconds(self, obj):
        return (
            obj.lessons.aggregate(total=Sum("duration_seconds"))["total"] or 0
        )

    def get_watched_duration_seconds(self, obj):
        return (
            obj.lessons.filter(is_completed=True).aggregate(
                total=Sum("duration_seconds")
            )["total"]
            or 0
        )
