import uuid

from django.conf import settings
from django.db import models


def resume_upload_path(instance, filename):
    """Store each user's PDF under a private user-specific UUID filename."""
    return f'resumes/user_{instance.user_id}/{uuid.uuid4().hex}.pdf'


class Resume(models.Model):
    """Uploaded PDF resume owned by a single user."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='resumes',
    )
    original_filename = models.CharField(max_length=255)
    file = models.FileField(upload_to=resume_upload_path)
    extracted_text = models.TextField(blank=True)
    page_count = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.original_filename} ({self.user_id})'
