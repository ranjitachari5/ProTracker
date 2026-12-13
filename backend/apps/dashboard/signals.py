from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from apps.courses.models import Course
from apps.internships.models import Internship
from apps.progress.models import Progress
from apps.projects.models import Project

from .cache import invalidate_user_dashboard_cache


@receiver(post_save, sender=Course)
@receiver(post_delete, sender=Course)
@receiver(post_save, sender=Project)
@receiver(post_delete, sender=Project)
@receiver(post_save, sender=Internship)
@receiver(post_delete, sender=Internship)
@receiver(post_save, sender=Progress)
@receiver(post_delete, sender=Progress)
def invalidate_dashboard_on_model_change(sender, instance, **kwargs):
    if getattr(instance, "user_id", None):
        invalidate_user_dashboard_cache(instance.user_id)
