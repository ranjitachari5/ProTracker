from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("apps.courses.urls")),
    path("api/", include("apps.progress.urls")),
    path("api/", include("apps.goals.urls")),
    path("api/", include("apps.projects.urls")),
    path("api/", include("apps.internships.urls")),
    path("api/auth/", include("apps.accounts.urls")),
    path("api/dashboard/", include("apps.dashboard.urls")),
    path("api/integrations/", include("apps.integrations.urls")),
]