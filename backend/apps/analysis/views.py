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

from apps.analysis.models import Analysis
from apps.analysis.serializers import (
    AnalysisAcceptedSerializer,
    AnalysisCreateSerializer,
    AnalysisDetailSerializer,
    AnalysisListSerializer,
)
from apps.analysis.tasks import mark_analysis_failed, run_analysis_task
from apps.core.mixins import OwnerQuerysetMixin
from apps.resumes.models import Resume

logger = logging.getLogger(__name__)


class AnalysisCreateThrottle(UserRateThrottle):
    """Per-user throttle for triggering new AI resume analyses."""

    scope = 'analysis'


class AnalysisListCreateView(OwnerQuerysetMixin, generics.ListCreateAPIView):
    """List the authenticated user's analyses or queue a new analysis."""

    queryset = Analysis.objects.select_related('resume')
    owner_field = 'user'
    permission_classes = [IsAuthenticated]

    def get_throttles(self):
        if self.request.method == 'POST':
            return [AnalysisCreateThrottle()]
        return []

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return AnalysisCreateSerializer
        return AnalysisListSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        resume = get_object_or_404(
            Resume.objects.filter(user=request.user),
            pk=serializer.validated_data['resume_id'],
        )
        job_description = serializer.validated_data['job_description']

        enqueue_failed = False
        analysis = None

        def _enqueue():
            nonlocal enqueue_failed
            try:
                run_analysis_task.apply_async(
                    args=(analysis.id,),
                    retry_policy=settings.CELERY_TASK_PUBLISH_RETRY_POLICY,
                )
            except (KombuError, RedisError, ConnectionError, OSError) as exc:
                enqueue_failed = True
                logger.error(
                    'Failed to enqueue analysis task (analysis_id=%s, error=%s).',
                    analysis.id,
                    type(exc).__name__,
                )
                mark_analysis_failed(analysis.id, 'queue_unavailable')

        with transaction.atomic():
            analysis = Analysis.objects.create(
                user=request.user,
                resume=resume,
                job_description=job_description,
                status=Analysis.Status.PENDING,
            )
            transaction.on_commit(_enqueue)

        if enqueue_failed:
            return Response(
                {
                    'detail': (
                        'Analysis queue is currently unavailable. '
                        'Please try again later.'
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        output_serializer = AnalysisAcceptedSerializer(analysis)
        return Response(output_serializer.data, status=status.HTTP_202_ACCEPTED)


class AnalysisDetailView(OwnerQuerysetMixin, generics.RetrieveDestroyAPIView):
    """Retrieve or delete a single analysis owned by the authenticated user."""

    queryset = Analysis.objects.select_related('resume')
    owner_field = 'user'
    permission_classes = [IsAuthenticated]
    serializer_class = AnalysisDetailSerializer

    def get_object(self):
        analysis = super().get_object()
        stale_cutoff = timezone.now() - timedelta(
            minutes=settings.ANALYSIS_STALE_TIMEOUT_MINUTES
        )
        if (
            analysis.status in (Analysis.Status.PENDING, Analysis.Status.PROCESSING)
            and analysis.created_at < stale_cutoff
        ):
            updated = Analysis.objects.filter(
                pk=analysis.pk,
                status__in=(Analysis.Status.PENDING, Analysis.Status.PROCESSING),
            ).update(
                status=Analysis.Status.FAILED,
                error_code='timeout',
                updated_at=timezone.now(),
            )
            if updated:
                analysis.refresh_from_db()
        return analysis
