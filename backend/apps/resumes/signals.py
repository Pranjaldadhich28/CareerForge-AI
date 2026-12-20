from django.db.models.signals import post_delete
from django.dispatch import receiver

from apps.resumes.models import Resume


@receiver(post_delete, sender=Resume)
def delete_resume_file_on_delete(sender, instance, **kwargs):
    """Remove stored PDF from disk whenever a Resume row is deleted."""
    if instance.file and instance.file.name:
        instance.file.storage.delete(instance.file.name)
