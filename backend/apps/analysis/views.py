from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle

from apps.analysis.models import Analysis
from apps.analysis.providers import (
    AIInvalidResponseError,
    AIProviderError,
    AIRateLimitError,
)
from apps.analysis.serializers import (
    AnalysisCreateSerializer,
    AnalysisDetailSerializer,
    AnalysisListSerializer,
)
from apps.analysis.services import run_resume_analysis
from apps.core.mixins import OwnerQuerysetMixin
from apps.resumes.models import Resume


class AnalysisCreateThrottle(UserRateThrottle):
    """Per-user throttle for triggering new AI resume analyses."""

    scope = 'analysis'


class AnalysisListCreateView(OwnerQuerysetMixin, generics.ListCreateAPIView):
    """List the authenticated user's analyses or create a new analysis."""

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

        try:
            validated_result, model_name = run_resume_analysis(resume, job_description)
        except AIRateLimitError:
            return Response(
                {
                    'detail': (
                        'AI rate limit or quota exceeded. Please try again later.'
                    )
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        except AIInvalidResponseError:
            return Response(
                {
                    'detail': (
                        'AI returned an invalid analysis response. '
                        'Please try again later.'
                    )
                },
                status=status.HTTP_502_BAD_GATEWAY,
            )
        except AIProviderError:
            return Response(
                {'detail': 'AI analysis service is unavailable right now.'},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        analysis = Analysis.objects.create(
            user=request.user,
            resume=resume,
            job_description=job_description,
            result=validated_result,
            alignment_score=validated_result['alignment_score'],
            model_name=model_name,
        )
        output_serializer = AnalysisDetailSerializer(analysis)
        return Response(output_serializer.data, status=status.HTTP_201_CREATED)


class AnalysisDetailView(OwnerQuerysetMixin, generics.RetrieveDestroyAPIView):
    """Retrieve or delete a single analysis owned by the authenticated user."""

    queryset = Analysis.objects.select_related('resume')
    owner_field = 'user'
    permission_classes = [IsAuthenticated]
    serializer_class = AnalysisDetailSerializer
