from django.contrib import admin

from apps.analysis.models import Analysis


@admin.register(Analysis)
class AnalysisAdmin(admin.ModelAdmin):
    """Admin configuration for saved resume analyses."""

    list_display = (
        'id',
        'user',
        'resume',
        'alignment_score',
        'model_name',
        'created_at',
    )
    list_filter = ('model_name', 'created_at')
    search_fields = ('user__email', 'resume__original_filename')
    readonly_fields = ('alignment_score', 'model_name', 'result', 'created_at')
