from django.urls import path
from .views import YouTubeImportView

urlpatterns = [
    path("youtube/import/", YouTubeImportView.as_view(), name="youtube-import"),
]
