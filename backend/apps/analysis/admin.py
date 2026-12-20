from django.contrib import admin

from apps.analysis.models import Analysis


@admin.register(Analysis)
class AnalysisAdmin(admin.ModelAdmin):
    """Admin configuration for saved resume analyses."""

    list_display = (
        'id',
        'user',
        'resume',
        'status',
        'alignment_score',
        'error_code',
        'model_name',
        'created_at',
    )
    list_filter = ('status', 'error_code', 'model_name', 'created_at')
    search_fields = ('user__email', 'resume__original_filename')
    readonly_fields = (
        'status',
        'alignment_score',
        'error_code',
        'model_name',
        'result',
        'created_at',
        'updated_at',
    )
