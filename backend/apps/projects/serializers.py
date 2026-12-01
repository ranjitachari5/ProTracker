from rest_framework import serializers

from .github_detector import GitHubDetectionError, parse_github_url
from .models import Project


class ProjectSerializer(serializers.ModelSerializer):
    class Meta:
        model = Project
        fields = [
            "id",
            "title",
            "short_description",
            "github_url",
            "live_url",
            "local_path",
            "technologies",
            "status",
            "start_date",
            "expected_completion_date",
            "actual_completed_date",
            "progress",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_title(self, value):
        cleaned = (value or "").strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError(
                "Project title must be at least 2 characters long."
            )
        return cleaned

    def validate_github_url(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            return ""
        try:
            parse_github_url(cleaned)
        except GitHubDetectionError as exc:
            raise serializers.ValidationError(str(exc)) from exc
        return cleaned

    def validate_technologies(self, value):
        if value is None:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError("Technologies must be a list of strings.")

        deduped = []
        seen = set()
        for item in value:
            if not isinstance(item, str):
                raise serializers.ValidationError("Each technology must be a string.")
            cleaned = item.strip()
            if not cleaned:
                continue
            key = cleaned.lower()
            if key not in seen:
                seen.add(key)
                deduped.append(cleaned)
        return deduped

    def validate(self, attrs):
        instance = getattr(self, "instance", None)
        start_date = attrs.get(
            "start_date",
            instance.start_date if instance else None,
        )
        expected_date = attrs.get(
            "expected_completion_date",
            instance.expected_completion_date if instance else None,
        )
        actual_date = attrs.get(
            "actual_completed_date",
            instance.actual_completed_date if instance else None,
        )

        if start_date and expected_date and expected_date < start_date:
            raise serializers.ValidationError(
                {
                    "expected_completion_date": (
                        "Expected completion date cannot be earlier than start date."
                    )
                }
            )

        if start_date and actual_date and actual_date < start_date:
            raise serializers.ValidationError(
                {
                    "actual_completed_date": (
                        "Actual completed date cannot be earlier than start date."
                    )
                }
            )

        return attrs


class DetectTechnologiesSerializer(serializers.Serializer):
    github_url = serializers.URLField(required=True, max_length=500)

    def validate_github_url(self, value):
        cleaned = (value or "").strip()
        try:
            parse_github_url(cleaned)
        except GitHubDetectionError as exc:
            raise serializers.ValidationError(str(exc)) from exc
        return cleaned
