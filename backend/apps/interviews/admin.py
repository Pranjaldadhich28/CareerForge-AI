from django.contrib import admin

from apps.interviews.models import InterviewSession


@admin.register(InterviewSession)
class InterviewSessionAdmin(admin.ModelAdmin):
    """Admin configuration for interview sessions (excludes feedback/answers)."""

    list_display = (
        'id',
        'user',
        'resume',
        'round_type',
        'question_count',
        'status',
        'overall_score',
        'error_code',
        'model_name',
        'created_at',
    )
    list_filter = ('round_type', 'status', 'error_code', 'model_name', 'created_at')
    search_fields = ('user__email', 'resume__original_filename')
    readonly_fields = (
        'status',
        'error_code',
        'overall_score',
        'feedback',
        'model_name',
        'created_at',
        'updated_at',
        'completed_at',
    )
