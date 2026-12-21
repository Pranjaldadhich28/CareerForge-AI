import logging

from celery import shared_task
from celery.exceptions import SoftTimeLimitExceeded
from django.db import transaction
from django.utils import timezone

from apps.analysis.providers import (
    AIInvalidResponseError,
    AIProviderError,
    AIRateLimitError,
)
from apps.interviews.models import InterviewQuestion, InterviewSession
from apps.interviews.services import (
    evaluate_interview_session,
    generate_interview_questions,
)

logger = logging.getLogger(__name__)


def mark_session_failed(session_id: int, error_code: str) -> None:
    """Persist a safe failure status and error code without storing raw errors."""
    InterviewSession.objects.filter(pk=session_id).update(
        status=InterviewSession.Status.FAILED,
        error_code=error_code,
        updated_at=timezone.now(),
    )


@shared_task(ignore_result=True)
def generate_questions_task(session_id: int) -> None:
    """Generate interview questions asynchronously with idempotent locking."""
    with transaction.atomic():
        try:
            session = (
                InterviewSession.objects.select_for_update()
                .select_related('resume')
                .get(pk=session_id)
            )
        except InterviewSession.DoesNotExist:
            return

        if session.status != InterviewSession.Status.GENERATING:
            return

    # Execute AI call outside database row lock.
    try:
        questions, model_name = generate_interview_questions(session)
    except AIRateLimitError:
        mark_session_failed(session_id, 'rate_limited')
        return
    except AIInvalidResponseError:
        mark_session_failed(session_id, 'invalid_response')
        return
    except AIProviderError:
        mark_session_failed(session_id, 'ai_busy')
        return
    except SoftTimeLimitExceeded:
        mark_session_failed(session_id, 'timeout')
        return
    except Exception as exc:
        logger.error(
            'Unexpected question generation error (session_id=%s, error=%s).',
            session_id,
            type(exc).__name__,
        )
        mark_session_failed(session_id, 'internal')
        return

    with transaction.atomic():
        locked = InterviewSession.objects.select_for_update().get(pk=session_id)
        if locked.status != InterviewSession.Status.GENERATING:
            return
        InterviewQuestion.objects.bulk_create(
            [
                InterviewQuestion(session=locked, order=idx, text=text)
                for idx, text in enumerate(questions, start=1)
            ]
        )
        locked.status = InterviewSession.Status.IN_PROGRESS
        locked.model_name = model_name
        locked.error_code = ''
        locked.save(update_fields=['status', 'model_name', 'error_code', 'updated_at'])


@shared_task(ignore_result=True)
def evaluate_interview_task(session_id: int) -> None:
    """Evaluate all interview answers asynchronously with idempotent locking."""
    with transaction.atomic():
        try:
            session = (
                InterviewSession.objects.select_for_update()
                .select_related('resume')
                .get(pk=session_id)
            )
        except InterviewSession.DoesNotExist:
            return

        if session.status != InterviewSession.Status.EVALUATING:
            return

        questions = list(session.questions.order_by('order'))

    # Execute AI call outside database row lock.
    try:
        feedback, overall_score, model_name = evaluate_interview_session(
            session,
            questions,
        )
    except AIRateLimitError:
        mark_session_failed(session_id, 'rate_limited')
        return
    except AIInvalidResponseError:
        mark_session_failed(session_id, 'invalid_response')
        return
    except AIProviderError:
        mark_session_failed(session_id, 'ai_busy')
        return
    except SoftTimeLimitExceeded:
        mark_session_failed(session_id, 'timeout')
        return
    except Exception as exc:
        logger.error(
            'Unexpected interview evaluation error (session_id=%s, error=%s).',
            session_id,
            type(exc).__name__,
        )
        mark_session_failed(session_id, 'internal')
        return

    now = timezone.now()
    with transaction.atomic():
        locked = InterviewSession.objects.select_for_update().get(pk=session_id)
        if locked.status != InterviewSession.Status.EVALUATING:
            return
        locked.status = InterviewSession.Status.COMPLETED
        locked.feedback = feedback
        locked.overall_score = overall_score
        locked.model_name = model_name
        locked.error_code = ''
        locked.completed_at = now
        locked.save(
            update_fields=[
                'status',
                'feedback',
                'overall_score',
                'model_name',
                'error_code',
                'completed_at',
                'updated_at',
            ]
        )
