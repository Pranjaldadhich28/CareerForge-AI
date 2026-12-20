from pathlib import Path

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from apps.resumes.models import Resume
from apps.resumes.services import validate_and_extract_resume_pdf


class ResumeUploadSerializer(serializers.ModelSerializer):
    """Validate, parse, and save a user's uploaded PDF resume."""

    file = serializers.FileField(write_only=True)

    class Meta:
        model = Resume
        fields = ('id', 'original_filename', 'file', 'page_count', 'created_at')
        read_only_fields = ('id', 'original_filename', 'page_count', 'created_at')

    def validate_file(self, value):
        try:
            self._extracted_data = validate_and_extract_resume_pdf(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(list(exc.messages)) from exc
        return value

    def create(self, validated_data):
        uploaded_file = validated_data['file']
        original_name = Path(uploaded_file.name).name[:255]
        return Resume.objects.create(
            user=self.context['request'].user,
            original_filename=original_name,
            file=uploaded_file,
            extracted_text=self._extracted_data['extracted_text'],
            page_count=self._extracted_data['page_count'],
        )


class ResumeListSerializer(serializers.ModelSerializer):
    """Summary representation for a user's resume list."""

    class Meta:
        model = Resume
        fields = ('id', 'original_filename', 'page_count', 'created_at')
        read_only_fields = fields


class ResumeDetailSerializer(serializers.ModelSerializer):
    """Detail representation including extracted resume text."""

    class Meta:
        model = Resume
        fields = (
            'id',
            'original_filename',
            'page_count',
            'extracted_text',
            'created_at',
        )
        read_only_fields = fields
