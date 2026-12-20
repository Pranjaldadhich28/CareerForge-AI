from django.contrib import admin

from apps.resumes.models import Resume


@admin.register(Resume)
class ResumeAdmin(admin.ModelAdmin):
    """Admin configuration for uploaded resumes."""

    list_display = ('id', 'original_filename', 'user', 'page_count', 'created_at')
    list_filter = ('created_at',)
    search_fields = ('original_filename', 'user__email')
    readonly_fields = ('created_at', 'page_count', 'extracted_text')
