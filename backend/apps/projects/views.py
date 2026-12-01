from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .github_detector import GitHubDetectionError, detect_technologies_from_github
from .models import Project
from .serializers import DetectTechnologiesSerializer, ProjectSerializer


class ProjectViewSet(viewsets.ModelViewSet):
    serializer_class = ProjectSerializer
    permission_classes = [IsAuthenticated]
    filterset_fields = ["status"]
    search_fields = ["title", "short_description"]
    ordering_fields = ["created_at", "updated_at", "progress", "title"]
    ordering = ["-created_at"]

    def get_queryset(self):
        queryset = Project.objects.filter(user=self.request.user)
        technology = (self.request.query_params.get("technology") or "").strip()
        if technology:
            target = technology.lower()
            matching_ids = [
                project.id
                for project in queryset
                if any(
                    isinstance(tech, str) and tech.strip().lower() == target
                    for tech in (project.technologies or [])
                )
            ]
            queryset = queryset.filter(id__in=matching_ids)
        return queryset

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    @action(detail=False, methods=["post"], url_path="detect-technologies")
    def detect_technologies(self, request):
        serializer = DetectTechnologiesSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        github_url = serializer.validated_data["github_url"]
        try:
            result = detect_technologies_from_github(github_url)
        except GitHubDetectionError as exc:
            return Response(
                {"detail": str(exc)},
                status=exc.status_code,
            )

        return Response(result, status=status.HTTP_200_OK)
