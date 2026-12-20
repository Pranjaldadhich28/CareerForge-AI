from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class Analysis(models.Model):
    """Stored resume vs job description estimated alignment analysis."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='analyses',
    )
    resume = models.ForeignKey(
        'resumes.Resume',
        on_delete=models.CASCADE,
        related_name='analyses',
    )
    job_description = models.TextField()
    result = models.JSONField()
    alignment_score = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(0), MaxValueValidator(100)],
    )
    model_name = models.CharField(max_length=100)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        verbose_name_plural = 'analyses'

    def __str__(self):
        return (
            f'Analysis #{self.id} '
            f'(resume={self.resume_id}, score={self.alignment_score})'
        )
