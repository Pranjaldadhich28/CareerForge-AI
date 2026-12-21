import logging
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from kombu.exceptions import KombuError
from redis.exceptions import RedisError
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

from apps.core.mixins import OwnerQuerysetMixin
from apps.interviews.models import InterviewQuestion, InterviewSession
from apps.interviews.serializers import (
    InterviewAcceptedSerializer,
    InterviewAnswerSerializer,
    InterviewCreateSerializer,
    InterviewDetailSerializer,
    InterviewListSerializer,
    InterviewQuestionSerializer,
)
from apps.interviews.tasks import (
    evaluate_interview_task,
    generate_questions_task,
    mark_session_failed,
)
from apps.resumes.models import Resume

logger = logging.getLogger(__name__)


class InterviewCreateThrottle(UserRateThrottle):
    """Per-user throttle for creating new mock interview sessions."""

    scope = 'interview'


class InterviewFinishThrottle(UserRateThrottle):
    """Per-user throttle for triggering/retrying interview evaluation."""

    scope = 'interview_finish'


class InterviewListCreateView(OwnerQuerysetMixin, generics.ListCreateAPIView):
    """List authenticated user's interview sessions or queue a new session."""

    queryset = InterviewSession.objects.select_related('resume')
    owner_field = 'user'
    permission_classes = [IsAuthenticated]

    def get_throttles(self):
        if self.request.method == 'POST':
            return [InterviewCreateThrottle()]
        return []

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return InterviewCreateSerializer
        return InterviewListSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        resume = get_object_or_404(
            Resume.objects.filter(user=request.user),
            pk=serializer.validated_data['resume_id'],
        )
        enqueue_failed = False
        session = None

        def _enqueue():
            nonlocal enqueue_failed
            try:
                generate_questions_task.apply_async(
                    args=(session.id,),
                    retry_policy=settings.CELERY_TASK_PUBLISH_RETRY_POLICY,
                )
            except (KombuError, RedisError, ConnectionError, OSError) as exc:
                enqueue_failed = True
                logger.error(
                    'Failed to enqueue interview questions task '
                    '(session_id=%s, error=%s).',
                    session.id,
                    type(exc).__name__,
                )
                mark_session_failed(session.id, 'queue_unavailable')

        with transaction.atomic():
            session = InterviewSession.objects.create(
                user=request.user,
                resume=resume,
                job_description=serializer.validated_data['job_description'],
                round_type=serializer.validated_data['round_type'],
                question_count=serializer.validated_data['question_count'],
                status=InterviewSession.Status.GENERATING,
            )
            transaction.on_commit(_enqueue)

        if enqueue_failed:
            return Response(
                {
                    'detail': (
                        'Interview queue is currently unavailable. '
                        'Please try again later.'
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        output_serializer = InterviewAcceptedSerializer(session)
        return Response(output_serializer.data, status=status.HTTP_202_ACCEPTED)


class InterviewDetailView(OwnerQuerysetMixin, generics.RetrieveDestroyAPIView):
    """Retrieve or delete a single interview session owned by request.user."""

    queryset = InterviewSession.objects.select_related('resume').prefetch_related(
        'questions'
    )
    owner_field = 'user'
    permission_classes = [IsAuthenticated]
    serializer_class = InterviewDetailSerializer

    def get_object(self):
        session = super().get_object()
        stale_cutoff = timezone.now() - timedelta(
            minutes=settings.INTERVIEW_STALE_TIMEOUT_MINUTES
        )
        stale_statuses = (
            InterviewSession.Status.GENERATING,
            InterviewSession.Status.EVALUATING,
        )
        if session.status in stale_statuses and session.created_at < stale_cutoff:
            updated = InterviewSession.objects.filter(
                pk=session.pk,
                status__in=stale_statuses,
            ).update(
                status=InterviewSession.Status.FAILED,
                error_code='timeout',
                updated_at=timezone.now(),
            )
            if updated:
                session.refresh_from_db()
        return session


class InterviewAnswerView(APIView):
    """Submit an answer or skip a single question in an in-progress session."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk):
        serializer = InterviewAnswerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        question_order = serializer.validated_data['question_order']
        answer_text = serializer.validated_data['answer_text']
        skipped = serializer.validated_data['skipped']

        with transaction.atomic():
            session = get_object_or_404(
                InterviewSession.objects.select_for_update().filter(user=request.user),
                pk=pk,
            )
            if session.status != InterviewSession.Status.IN_PROGRESS:
                return Response(
                    {'detail': 'Answers can only be submitted while in progress.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            try:
                question = InterviewQuestion.objects.select_for_update().get(
                    session=session,
                    order=question_order,
                )
            except InterviewQuestion.DoesNotExist:
                return Response(
                    {'detail': 'Invalid question_order for this session.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if question.answered_at is not None or question.skipped:
                return Response(
                    {'detail': 'This question has already been answered or skipped.'},
                    status=status.HTTP_409_CONFLICT,
                )

            question.answer_text = '' if skipped else answer_text
            question.skipped = skipped
            question.answered_at = timezone.now()
            question.save(update_fields=['answer_text', 'skipped', 'answered_at'])

        return Response(
            InterviewQuestionSerializer(question).data,
            status=status.HTTP_200_OK,
        )


class InterviewFinishView(APIView):
    """Finish an interview session (or retry failed evaluation) and queue scoring."""

    permission_classes = [IsAuthenticated]
    throttle_classes = [InterviewFinishThrottle]

    def post(self, request, pk):
        enqueue_failed = False
        session_id = None

        with transaction.atomic():
            session = get_object_or_404(
                InterviewSession.objects.select_for_update().filter(user=request.user),
                pk=pk,
            )
            if session.status not in (
                InterviewSession.Status.IN_PROGRESS,
                InterviewSession.Status.FAILED,
            ):
                return Response(
                    {
                        'detail': (
                            'Only in-progress or failed sessions can be finished.'
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if not session.questions.exists():
                return Response(
                    {'detail': 'This session has no generated questions to evaluate.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            has_answered = (
                session.questions.filter(skipped=False)
                .exclude(answer_text='')
                .exists()
            )
            if not has_answered:
                return Response(
                    {
                        'detail': (
                            'Please answer at least one question before finishing.'
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            # Mark any unanswered questions as skipped.
            session.questions.filter(skipped=False, answer_text='').update(
                skipped=True,
                answered_at=timezone.now(),
            )

            session.status = InterviewSession.Status.EVALUATING
            session.error_code = ''
            session.save(update_fields=['status', 'error_code', 'updated_at'])
            session_id = session.id

            def _enqueue():
                nonlocal enqueue_failed
                try:
                    evaluate_interview_task.apply_async(
                        args=(session_id,),
                        retry_policy=settings.CELERY_TASK_PUBLISH_RETRY_POLICY,
                    )
                except (KombuError, RedisError, ConnectionError, OSError) as exc:
                    enqueue_failed = True
                    logger.error(
                        'Failed to enqueue interview evaluation task '
                        '(session_id=%s, error=%s).',
                        session_id,
                        type(exc).__name__,
                    )
                    mark_session_failed(session_id, 'queue_unavailable')

            transaction.on_commit(_enqueue)

        if enqueue_failed:
            return Response(
                {
                    'detail': (
                        'Interview queue is currently unavailable. '
                        'Please try again later.'
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response(
            {'id': session_id, 'status': InterviewSession.Status.EVALUATING},
            status=status.HTTP_202_ACCEPTED,
        )
