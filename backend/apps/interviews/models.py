from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class InterviewSession(models.Model):
    """Text-based mock interview session owned by a single user."""

    class RoundType(models.TextChoices):
        HR = 'hr', 'HR'
        TECHNICAL = 'technical', 'Technical'
        PROJECT = 'project', 'Project'
        CODING_APPROACH = 'coding_approach', 'Coding Approach'

    class Status(models.TextChoices):
        GENERATING = 'generating', 'Generating'
        IN_PROGRESS = 'in_progress', 'In Progress'
        EVALUATING = 'evaluating', 'Evaluating'
        COMPLETED = 'completed', 'Completed'
        FAILED = 'failed', 'Failed'

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='interview_sessions',
    )
    resume = models.ForeignKey(
        'resumes.Resume',
        on_delete=models.CASCADE,
        related_name='interview_sessions',
    )
    job_description = models.TextField()
    round_type = models.CharField(
        max_length=20,
        choices=RoundType.choices,
    )
    question_count = models.PositiveSmallIntegerField(
        default=5,
        validators=[MinValueValidator(3), MaxValueValidator(8)],
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.GENERATING,
    )
    error_code = models.CharField(max_length=50, blank=True, default='')
    overall_score = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0), MaxValueValidator(100)],
    )
    feedback = models.JSONField(null=True, blank=True)
    model_name = models.CharField(max_length=100, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return (
            f'Interview #{self.id} '
            f'({self.round_type}, status={self.status}, score={self.overall_score})'
        )


class InterviewQuestion(models.Model):
    """Single generated question and candidate answer inside an InterviewSession."""

    session = models.ForeignKey(
        InterviewSession,
        on_delete=models.CASCADE,
        related_name='questions',
    )
    order = models.PositiveSmallIntegerField()
    text = models.TextField()
    answer_text = models.TextField(blank=True, default='')
    answered_at = models.DateTimeField(null=True, blank=True)
    skipped = models.BooleanField(default=False)

    class Meta:
        ordering = ['order']
        constraints = [
            models.UniqueConstraint(
                fields=['session', 'order'],
                name='unique_session_question_order',
            ),
        ]

    def __str__(self):
        return f'Session #{self.session_id} Q{self.order}'
