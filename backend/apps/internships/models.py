import os
import re
import uuid

from django.conf import settings
from django.db import models

INTERNSHIP_STATUS_CHOICES = [
    ("applied", "Applied"),
    ("interview_scheduled", "Interview Scheduled"),
    ("selected", "Selected"),
    ("rejected", "Rejected"),
]


def internship_resume_upload_path(instance, filename):
    base_name = os.path.basename(filename or "resume.pdf")
    safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", base_name)
    if not safe_name.lower().endswith(".pdf"):
        safe_name = f"{safe_name}.pdf"
    unique_prefix = uuid.uuid4().hex[:12]
    return f"resumes/user_{instance.user_id}/{unique_prefix}_{safe_name}"


class Internship(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="internships",
    )
    company_name = models.CharField(max_length=150)
    company_website = models.URLField(max_length=500, blank=True)
    role = models.CharField(max_length=150)
    resume = models.FileField(
        upload_to=internship_resume_upload_path,
        blank=True,
        null=True,
    )
    status = models.CharField(
        max_length=30,
        choices=INTERNSHIP_STATUS_CHOICES,
        default="applied",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.company_name} - {self.role} ({self.user.username})"
