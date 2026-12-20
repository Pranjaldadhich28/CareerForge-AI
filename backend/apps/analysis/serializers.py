from django.conf import settings
from rest_framework import serializers

from apps.analysis.models import Analysis


class AnalysisCreateSerializer(serializers.Serializer):
    """Validate incoming resume analysis creation request."""

    resume_id = serializers.IntegerField(min_value=1)
    job_description = serializers.CharField(trim_whitespace=True)

    def validate_job_description(self, value):
        min_len = settings.JD_MIN_LENGTH
        max_len = settings.JD_MAX_LENGTH
        if len(value) < min_len:
            raise serializers.ValidationError(
                f'Job description must be at least {min_len} characters long.'
            )
        if len(value) > max_len:
            raise serializers.ValidationError(
                f'Job description must not exceed {max_len} characters.'
            )
        return value


class AnalysisAcceptedSerializer(serializers.ModelSerializer):
    """Immediate 202 response representation when an analysis is queued."""

    resume_id = serializers.IntegerField(read_only=True)
    resume_filename = serializers.CharField(
        source='resume.original_filename',
        read_only=True,
    )

    class Meta:
        model = Analysis
        fields = ('id', 'status', 'resume_id', 'resume_filename', 'created_at')
        read_only_fields = fields


class AnalysisListSerializer(serializers.ModelSerializer):
    """Summary representation for a user's saved analyses."""

    resume_filename = serializers.CharField(
        source='resume.original_filename',
        read_only=True,
    )

    class Meta:
        model = Analysis
        fields = (
            'id',
            'status',
            'resume_filename',
            'alignment_score',
            'error_code',
            'created_at',
            'updated_at',
        )
        read_only_fields = fields


class AnalysisDetailSerializer(serializers.ModelSerializer):
    """Full representation including status and structured AI result when done."""

    resume_id = serializers.IntegerField(read_only=True)
    resume_filename = serializers.CharField(
        source='resume.original_filename',
        read_only=True,
    )
    result = serializers.SerializerMethodField()

    class Meta:
        model = Analysis
        fields = (
            'id',
            'status',
            'resume_id',
            'resume_filename',
            'job_description',
            'alignment_score',
            'result',
            'model_name',
            'error_code',
            'created_at',
            'updated_at',
        )
        read_only_fields = fields

    def get_result(self, obj):
        if obj.status != Analysis.Status.DONE:
            return None
        return obj.result
