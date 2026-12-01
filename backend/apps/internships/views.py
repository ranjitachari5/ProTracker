import os
import re

from django.http import FileResponse, Http404
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated

from .models import Internship
from .serializers import InternshipSerializer


class InternshipViewSet(viewsets.ModelViewSet):
    serializer_class = InternshipSerializer
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filterset_fields = ["status"]
    search_fields = ["company_name", "role"]
    ordering_fields = ["created_at", "updated_at", "company_name"]
    ordering = ["-created_at"]

    def get_queryset(self):
        return Internship.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    def perform_update(self, serializer):
        instance = self.get_object()
        old_resume_name = instance.resume.name if instance.resume else ""
        old_storage = instance.resume.storage if instance.resume else None

        updated = serializer.save()

        new_resume_name = updated.resume.name if updated.resume else ""
        if old_resume_name and new_resume_name and old_resume_name != new_resume_name:
            if old_storage and old_storage.exists(old_resume_name):
                old_storage.delete(old_resume_name)

    def perform_destroy(self, instance):
        resume_name = instance.resume.name if instance.resume else ""
        storage = instance.resume.storage if instance.resume else None
        instance.delete()
        if resume_name and storage and storage.exists(resume_name):
            storage.delete(resume_name)

    @action(detail=True, methods=["get"], url_path="resume")
    def download_resume(self, request, pk=None):
        internship = self.get_object()
        if not internship.resume or not internship.resume.name:
            raise Http404("No resume uploaded for this application.")

        if not internship.resume.storage.exists(internship.resume.name):
            raise Http404("Resume file not found.")

        raw_name = os.path.basename(internship.resume.name)
        display_name = re.sub(r"^[0-9a-f]{12}_", "", raw_name)
        download_mode = request.query_params.get("download") in ("1", "true", "yes")
        disposition = "attachment" if download_mode else "inline"

        file_handle = internship.resume.open("rb")
        response = FileResponse(file_handle, content_type="application/pdf")
        response["Content-Disposition"] = f'{disposition}; filename="{display_name}"'
        response["X-Content-Type-Options"] = "nosniff"
        return response
