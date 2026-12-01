import os
import re

from rest_framework import serializers

from .models import Internship

MAX_RESUME_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB
ALLOWED_PDF_CONTENT_TYPES = {
    "application/pdf",
    "application/x-pdf",
    "application/octet-stream",
}


class InternshipSerializer(serializers.ModelSerializer):
    resume = serializers.FileField(write_only=True, required=False, allow_null=True)
    resume_filename = serializers.SerializerMethodField()
    has_resume = serializers.SerializerMethodField()

    class Meta:
        model = Internship
        fields = [
            "id",
            "company_name",
            "company_website",
            "role",
            "resume",
            "resume_filename",
            "has_resume",
            "status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "resume_filename", "has_resume", "created_at", "updated_at"]

    def get_has_resume(self, obj):
        return bool(obj.resume and obj.resume.name)

    def get_resume_filename(self, obj):
        if not obj.resume or not obj.resume.name:
            return ""
        base_name = os.path.basename(obj.resume.name)
        return re.sub(r"^[0-9a-f]{12}_", "", base_name)

    def validate_company_name(self, value):
        cleaned = (value or "").strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError(
                "Company name must be at least 2 characters long."
            )
        return cleaned

    def validate_role(self, value):
        cleaned = (value or "").strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError(
                "Role must be at least 2 characters long."
            )
        return cleaned

    def validate_resume(self, value):
        if value is None:
            return None

        filename = (getattr(value, "name", "") or "").lower()
        if not filename.endswith(".pdf"):
            raise serializers.ValidationError("Only PDF resume files (.pdf) are allowed.")

        content_type = (getattr(value, "content_type", "") or "").lower()
        if content_type and content_type not in ALLOWED_PDF_CONTENT_TYPES:
            raise serializers.ValidationError("Uploaded file must be a valid PDF.")

        if value.size > MAX_RESUME_SIZE_BYTES:
            raise serializers.ValidationError("Resume file size must not exceed 5 MB.")

        try:
            pos = value.tell()
            header = value.read(5)
            value.seek(pos)
        except Exception as exc:
            raise serializers.ValidationError("Unable to read uploaded PDF file.") from exc

        if header != b"%PDF-":
            raise serializers.ValidationError("Uploaded file is not a valid PDF document.")

        return value
