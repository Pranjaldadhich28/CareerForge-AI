from django.conf import settings
from rest_framework import serializers

from apps.interviews.models import InterviewQuestion, InterviewSession


class InterviewCreateSerializer(serializers.Serializer):
    """Validate incoming mock interview creation request."""

    resume_id = serializers.IntegerField(min_value=1)
    job_description = serializers.CharField(trim_whitespace=True)
    round_type = serializers.ChoiceField(choices=InterviewSession.RoundType.choices)
    question_count = serializers.IntegerField(
        default=5,
        min_value=settings.INTERVIEW_QUESTION_MIN_COUNT,
        max_value=settings.INTERVIEW_QUESTION_MAX_COUNT,
    )

    def validate_job_description(self, value):
        min_len = settings.INTERVIEW_JD_MIN_LENGTH
        max_len = settings.INTERVIEW_JD_MAX_LENGTH
        if len(value) < min_len:
            raise serializers.ValidationError(
                f'Job description must be at least {min_len} characters long.'
            )
        if len(value) > max_len:
            raise serializers.ValidationError(
                f'Job description must not exceed {max_len} characters.'
            )
        return value


class InterviewAcceptedSerializer(serializers.ModelSerializer):
    """Immediate 202 response when session generation is queued."""

    resume_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = InterviewSession
        fields = (
            'id',
            'status',
            'resume_id',
            'round_type',
            'question_count',
            'created_at',
        )
        read_only_fields = fields


class InterviewQuestionSerializer(serializers.ModelSerializer):
    """Question and owner answer representation."""

    class Meta:
        model = InterviewQuestion
        fields = ('order', 'text', 'answer_text', 'answered_at', 'skipped')
        read_only_fields = fields


class InterviewAnswerSerializer(serializers.Serializer):
    """Validate answer or skip submission for a single question."""

    question_order = serializers.IntegerField(min_value=1)
    answer_text = serializers.CharField(
        required=False,
        allow_blank=True,
        default='',
        trim_whitespace=True,
    )
    skipped = serializers.BooleanField(required=False, default=False)

    def validate(self, attrs):
        skipped = attrs.get('skipped', False)
        answer_text = attrs.get('answer_text', '')
        if not skipped:
            min_len = settings.INTERVIEW_ANSWER_MIN_CHARS
            max_len = settings.INTERVIEW_ANSWER_MAX_CHARS
            if len(answer_text) < min_len:
                raise serializers.ValidationError(
                    {
                        'answer_text': (
                            f'Answer must be at least {min_len} characters long.'
                        )
                    }
                )
            if len(answer_text) > max_len:
                raise serializers.ValidationError(
                    {
                        'answer_text': (
                            f'Answer must not exceed {max_len} characters.'
                        )
                    }
                )
        else:
            attrs['answer_text'] = ''
        return attrs


class InterviewListSerializer(serializers.ModelSerializer):
    """Summary representation for a user's interview sessions."""

    class Meta:
        model = InterviewSession
        fields = (
            'id',
            'round_type',
            'status',
            'overall_score',
            'question_count',
            'created_at',
        )
        read_only_fields = fields


class InterviewDetailSerializer(serializers.ModelSerializer):
    """Full interview session detail; feedback only exposed when completed."""

    resume_id = serializers.IntegerField(read_only=True)
    resume_filename = serializers.CharField(
        source='resume.original_filename',
        read_only=True,
    )
    questions = InterviewQuestionSerializer(many=True, read_only=True)
    feedback = serializers.SerializerMethodField()

    class Meta:
        model = InterviewSession
        fields = (
            'id',
            'status',
            'error_code',
            'resume_id',
            'resume_filename',
            'round_type',
            'question_count',
            'overall_score',
            'feedback',
            'model_name',
            'questions',
            'created_at',
            'updated_at',
            'completed_at',
        )
        read_only_fields = fields

    def get_feedback(self, obj):
        if obj.status != InterviewSession.Status.COMPLETED:
            return None
        return obj.feedback
