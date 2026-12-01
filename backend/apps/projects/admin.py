from django.contrib import admin
from .models import Project


@admin.register(Project)
class ProjectAdmin(admin.ModelAdmin):
    list_display = ("title", "user", "status", "progress", "created_at")
    list_filter = ("status",)
    search_fields = ("title", "short_description", "user__username")
