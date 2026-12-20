import logging

from celery import shared_task
from celery.exceptions import SoftTimeLimitExceeded
from django.db import transaction
from django.utils import timezone

from apps.analysis.models import Analysis
from apps.analysis.providers import (
    AIInvalidResponseError,
    AIProviderError,
    AIRateLimitError,
)
from apps.analysis.services import run_resume_analysis

logger = logging.getLogger(__name__)


def mark_analysis_failed(analysis_id: int, error_code: str) -> None:
    """Persist a safe failure status and error code without storing raw errors."""
    Analysis.objects.filter(pk=analysis_id).update(
        status=Analysis.Status.FAILED,
        error_code=error_code,
        updated_at=timezone.now(),
    )


@shared_task(ignore_result=True)
def run_analysis_task(analysis_id: int) -> None:
    """Execute resume vs JD analysis asynchronously with idempotent row locking."""
    with transaction.atomic():
        try:
            analysis = (
                Analysis.objects.select_for_update()
                .select_related('resume')
                .get(pk=analysis_id)
            )
        except Analysis.DoesNotExist:
            return

        if analysis.status != Analysis.Status.PENDING:
            return

        analysis.status = Analysis.Status.PROCESSING
        analysis.error_code = ''
        analysis.save(update_fields=['status', 'error_code', 'updated_at'])

    # Execute AI call outside the database row lock.
    try:
        validated_result, model_name = run_resume_analysis(
            analysis.resume,
            analysis.job_description,
        )
    except AIRateLimitError:
        mark_analysis_failed(analysis_id, 'rate_limited')
        return
    except AIInvalidResponseError:
        mark_analysis_failed(analysis_id, 'invalid_response')
        return
    except AIProviderError:
        mark_analysis_failed(analysis_id, 'ai_busy')
        return
    except SoftTimeLimitExceeded:
        mark_analysis_failed(analysis_id, 'timeout')
        return
    except Exception as exc:
        logger.error(
            'Unexpected analysis task error (analysis_id=%s, error=%s).',
            analysis_id,
            type(exc).__name__,
        )
        mark_analysis_failed(analysis_id, 'internal')
        return

    Analysis.objects.filter(pk=analysis_id).update(
        status=Analysis.Status.DONE,
        result=validated_result,
        alignment_score=validated_result['alignment_score'],
        model_name=model_name,
        error_code='',
        updated_at=timezone.now(),
    )
