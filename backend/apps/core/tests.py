import logging
import threading
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ImproperlyConfigured
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import RefreshToken

from apps.analysis.models import Analysis
from apps.core import task_runner
from apps.interviews.models import InterviewSession
from apps.resumes.models import Resume
from config.env_guards import (
    build_database_config,
    parse_csv_env,
    validate_s3_config,
    validate_secret_key,
    validate_task_runner,
)

User = get_user_model()
PROGRESS_URL = '/api/v1/progress/'


@pytest.fixture(autouse=True)
def temp_media_root(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path / 'media'


def make_user(email: str):
    return User.objects.create_user(email=email, password='StrongTestPassword!123')


def auth_client(user) -> APIClient:
    client = APIClient()
    refresh = RefreshToken.for_user(user)
    client.credentials(HTTP_AUTHORIZATION=f'Bearer {refresh.access_token}')
    return client


def make_resume(user, filename: str = 'resume.pdf') -> Resume:
    return Resume.objects.create(
        user=user,
        original_filename=filename,
        file=SimpleUploadedFile(
            filename, b'%PDF-1.4\n%test\n', content_type='application/pdf'
        ),
        extracted_text='Python Django PostgreSQL backend developer resume text.',
        page_count=1,
    )


def make_interview(
    user,
    resume,
    *,
    round_type: str = InterviewSession.RoundType.TECHNICAL,
    status_value: str = InterviewSession.Status.COMPLETED,
    overall_score: int | None = 70,
    question_count: int = 5,
    feedback=None,
    completed_at=None,
) -> InterviewSession:
    session = InterviewSession.objects.create(
        user=user,
        resume=resume,
        job_description='Backend Engineer role requiring Python, Django, and SQL.',
        round_type=round_type,
        question_count=question_count,
        status=status_value,
        overall_score=overall_score,
        feedback=feedback,
        completed_at=completed_at,
    )
    return session


def make_analysis(
    user,
    resume,
    *,
    status_value: str = Analysis.Status.DONE,
    alignment_score: int | None = 75,
    created_at=None,
) -> Analysis:
    analysis = Analysis.objects.create(
        user=user,
        resume=resume,
        job_description='Backend Engineer role requiring Python, Django, and SQL.',
        status=status_value,
        alignment_score=alignment_score,
        result={'summary': 'ok'} if status_value == Analysis.Status.DONE else None,
    )
    if created_at is not None:
        Analysis.objects.filter(pk=analysis.pk).update(created_at=created_at)
        analysis.refresh_from_db()
    return analysis


@pytest.mark.django_db
def test_progress_requires_authentication():
    client = APIClient()
    response = client.get(PROGRESS_URL)
    assert response.status_code == status.HTTP_401_UNAUTHORIZED


@pytest.mark.django_db
def test_progress_empty_user_returns_defaults():
    user = make_user('empty@example.com')
    response = auth_client(user).get(PROGRESS_URL)

    assert response.status_code == status.HTTP_200_OK
    assert response.data == {
        'summary': {
            'interviews_completed': 0,
            'analyses_done': 0,
            'latest_interview_score': None,
            'latest_alignment_score': None,
            'interview_score_change': None,
        },
        'interviews': {
            'trend': [],
            'by_round': [],
            'recent_improvement_areas': [],
            'totals': {
                'completed': 0,
                'in_progress': 0,
                'failed': 0,
            },
        },
        'analyses': {
            'trend': [],
            'totals': {
                'done': 0,
                'failed': 0,
            },
        },
    }


@pytest.mark.django_db
def test_progress_mixed_data_order_round_order_and_score_change():
    user = make_user('mixed@example.com')
    resume_old = make_resume(user, 'v1.pdf')
    resume_new = make_resume(user, 'v2.pdf')
    now = timezone.now()

    make_interview(
        user,
        resume_old,
        round_type=InterviewSession.RoundType.TECHNICAL,
        overall_score=60,
        completed_at=now - timedelta(days=4),
        feedback={'improvement_areas': ['Use STAR structure', 'Add metrics']},
    )
    make_interview(
        user,
        resume_old,
        round_type=InterviewSession.RoundType.HR,
        overall_score=80,
        completed_at=now - timedelta(days=3),
        feedback={'improvement_areas': ['add metrics', 'Keep answers concise']},
    )
    make_interview(
        user,
        resume_new,
        round_type=InterviewSession.RoundType.CODING_APPROACH,
        overall_score=70,
        completed_at=now - timedelta(days=2),
        feedback={'improvement_areas': ['Clarify edge cases']},
    )
    make_interview(
        user,
        resume_new,
        round_type=InterviewSession.RoundType.TECHNICAL,
        overall_score=75,
        completed_at=now - timedelta(days=1),
        feedback={'improvement_areas': ['Explain indexing']},
    )
    # Non-completed statuses should not affect scores or trend.
    make_interview(
        user,
        resume_new,
        round_type=InterviewSession.RoundType.PROJECT,
        status_value=InterviewSession.Status.IN_PROGRESS,
        overall_score=None,
    )
    make_interview(
        user,
        resume_new,
        round_type=InterviewSession.RoundType.TECHNICAL,
        status_value=InterviewSession.Status.FAILED,
        overall_score=None,
    )
    make_interview(
        user,
        resume_new,
        round_type=InterviewSession.RoundType.TECHNICAL,
        status_value=InterviewSession.Status.GENERATING,
        overall_score=None,
    )
    make_interview(
        user,
        resume_new,
        round_type=InterviewSession.RoundType.TECHNICAL,
        status_value=InterviewSession.Status.EVALUATING,
        overall_score=None,
    )

    make_analysis(
        user,
        resume_old,
        status_value=Analysis.Status.DONE,
        alignment_score=62,
        created_at=now - timedelta(days=3),
    )
    make_analysis(
        user,
        resume_new,
        status_value=Analysis.Status.DONE,
        alignment_score=78,
        created_at=now - timedelta(days=1),
    )
    make_analysis(
        user,
        resume_new,
        status_value=Analysis.Status.FAILED,
        alignment_score=None,
        created_at=now,
    )
    make_analysis(
        user,
        resume_new,
        status_value=Analysis.Status.PENDING,
        alignment_score=None,
        created_at=now,
    )

    response = auth_client(user).get(PROGRESS_URL)
    assert response.status_code == status.HTTP_200_OK
    data = response.data

    assert data['summary'] == {
        'interviews_completed': 4,
        'analyses_done': 2,
        'latest_interview_score': 75,
        'latest_alignment_score': 78,
        'interview_score_change': 5,
    }
    assert [row['overall_score'] for row in data['interviews']['trend']] == [
        60,
        80,
        70,
        75,
    ]
    # Fixed order: hr, technical, (project omitted because none completed),
    # coding_approach.
    assert data['interviews']['by_round'] == [
        {
            'round_type': 'hr',
            'count': 1,
            'average_score': 80.0,
            'best_score': 80,
            'latest_score': 80,
        },
        {
            'round_type': 'technical',
            'count': 2,
            'average_score': 67.5,
            'best_score': 75,
            'latest_score': 75,
        },
        {
            'round_type': 'coding_approach',
            'count': 1,
            'average_score': 70.0,
            'best_score': 70,
            'latest_score': 70,
        },
    ]
    assert data['interviews']['totals'] == {
        'completed': 4,
        'in_progress': 1,
        'failed': 1,
    }
    # Only last 3 completed sessions included (oldest technical area excluded).
    assert data['interviews']['recent_improvement_areas'] == [
        'Explain indexing',
        'Clarify edge cases',
        'add metrics',
        'Keep answers concise',
    ]
    assert [row['resume_filename'] for row in data['analyses']['trend']] == [
        'v1.pdf',
        'v2.pdf',
    ]
    assert [row['alignment_score'] for row in data['analyses']['trend']] == [62, 78]
    assert data['analyses']['totals'] == {'done': 2, 'failed': 1}


@pytest.mark.django_db
def test_progress_tie_breaks_by_highest_id_when_timestamps_match():
    user = make_user('tiebreak@example.com')
    resume = make_resume(user, 'tie.pdf')
    same_time = timezone.now()

    first_i = make_interview(
        user,
        resume,
        round_type=InterviewSession.RoundType.TECHNICAL,
        overall_score=55,
        completed_at=same_time,
    )
    second_i = make_interview(
        user,
        resume,
        round_type=InterviewSession.RoundType.TECHNICAL,
        overall_score=82,
        completed_at=same_time,
    )
    assert second_i.id > first_i.id

    first_a = make_analysis(
        user,
        resume,
        alignment_score=48,
        created_at=same_time,
    )
    second_a = make_analysis(
        user,
        resume,
        alignment_score=91,
        created_at=same_time,
    )
    assert second_a.id > first_a.id

    response = auth_client(user).get(PROGRESS_URL)
    assert response.status_code == status.HTTP_200_OK
    data = response.data

    assert data['summary']['latest_interview_score'] == 82
    assert data['summary']['interview_score_change'] == 27
    assert data['summary']['latest_alignment_score'] == 91
    assert data['interviews']['by_round'][0]['latest_score'] == 82
    assert [row['id'] for row in data['interviews']['trend']] == [
        first_i.id,
        second_i.id,
    ]
    assert [row['id'] for row in data['analyses']['trend']] == [
        first_a.id,
        second_a.id,
    ]


@pytest.mark.django_db
def test_progress_isolates_user_data():
    user_a = make_user('usera@example.com')
    user_b = make_user('userb@example.com')
    resume_b = make_resume(user_b, 'secret_b.pdf')

    make_interview(
        user_b,
        resume_b,
        overall_score=95,
        completed_at=timezone.now(),
        feedback={'improvement_areas': ['Private feedback B']},
    )
    make_analysis(
        user_b,
        resume_b,
        alignment_score=99,
    )

    response = auth_client(user_a).get(PROGRESS_URL)
    assert response.status_code == status.HTTP_200_OK
    assert response.data['summary']['interviews_completed'] == 0
    assert response.data['summary']['analyses_done'] == 0
    assert response.data['interviews']['trend'] == []
    assert response.data['interviews']['recent_improvement_areas'] == []
    assert response.data['analyses']['trend'] == []


@pytest.mark.django_db
def test_progress_single_interview_has_null_score_change():
    user = make_user('single@example.com')
    resume = make_resume(user)
    make_interview(user, resume, overall_score=64, completed_at=timezone.now())

    response = auth_client(user).get(PROGRESS_URL)
    assert response.status_code == status.HTTP_200_OK
    assert response.data['summary']['latest_interview_score'] == 64
    assert response.data['summary']['interview_score_change'] is None


@pytest.mark.django_db
def test_progress_caps_trends_at_20_oldest_to_newest():
    user = make_user('cap20@example.com')
    resume = make_resume(user)
    base = timezone.now() - timedelta(days=30)

    for i in range(25):
        make_interview(
            user,
            resume,
            overall_score=i * 4,
            completed_at=base + timedelta(days=i),
        )
        make_analysis(
            user,
            resume,
            alignment_score=i * 4,
            created_at=base + timedelta(days=i),
        )

    response = auth_client(user).get(PROGRESS_URL)
    assert response.status_code == status.HTTP_200_OK
    i_scores = [row['overall_score'] for row in response.data['interviews']['trend']]
    a_scores = [row['alignment_score'] for row in response.data['analyses']['trend']]

    assert len(i_scores) == 20
    assert i_scores == [i * 4 for i in range(5, 25)]
    assert len(a_scores) == 20
    assert a_scores == [i * 4 for i in range(5, 25)]
    assert response.data['summary']['interviews_completed'] == 25
    assert response.data['summary']['analyses_done'] == 25


@pytest.mark.django_db
def test_progress_skips_malformed_feedback_and_caps_deduped_areas():
    user = make_user('malformed@example.com')
    resume = make_resume(user)
    now = timezone.now()

    make_interview(
        user,
        resume,
        completed_at=now - timedelta(hours=3),
        feedback='not-a-dict',
    )
    make_interview(
        user,
        resume,
        completed_at=now - timedelta(hours=2),
        feedback={'improvement_areas': 'should-be-a-list'},
    )
    make_interview(
        user,
        resume,
        completed_at=now - timedelta(hours=1),
        feedback={
            'improvement_areas': [
                None,
                123,
                '   ',
                'Area 1',
                'area 1',
                'Area 2',
                'Area 3',
                'Area 4',
                'Area 5',
                'Area 6',
                'Area 7',
                'Area 8',
                'Area 9',
            ]
        },
    )

    response = auth_client(user).get(PROGRESS_URL)
    assert response.status_code == status.HTTP_200_OK
    assert response.data['interviews']['recent_improvement_areas'] == [
        'Area 1',
        'Area 2',
        'Area 3',
        'Area 4',
        'Area 5',
        'Area 6',
        'Area 7',
        'Area 8',
    ]


@pytest.mark.django_db
def test_progress_query_count_is_constant(django_assert_max_num_queries):
    user = make_user('queries@example.com')
    resume = make_resume(user)
    now = timezone.now()

    for i in range(10):
        make_interview(
            user,
            resume,
            round_type=InterviewSession.RoundType.choices[i % 4][0],
            overall_score=50 + i,
            completed_at=now - timedelta(days=i),
            feedback={'improvement_areas': [f'Focus {i}']},
        )
        make_analysis(
            user,
            resume,
            alignment_score=60 + i,
            created_at=now - timedelta(days=i),
        )

    client = auth_client(user)
    # Max 7 queries: 1 JWT auth user lookup + 6 aggregation queries in
    # build_user_progress (no N+1 regardless of session/analysis count).
    with django_assert_max_num_queries(7):
        response = client.get(PROGRESS_URL)

    assert response.status_code == status.HTTP_200_OK
    assert response.data['summary']['interviews_completed'] == 10
    assert response.data['summary']['analyses_done'] == 10


def test_enqueue_task_celery_mode_calls_apply_async(settings):
    settings.TASK_RUNNER = 'celery'
    fake_task = SimpleNamespace(
        name='fake_celery_task',
        apply_async=MagicMock(),
        run=MagicMock(),
    )

    task_runner.enqueue_task(fake_task, 42)

    fake_task.apply_async.assert_called_once_with(
        args=(42,),
        retry_policy=settings.CELERY_TASK_PUBLISH_RETRY_POLICY,
    )
    fake_task.run.assert_not_called()


def test_enqueue_task_thread_mode_runs_without_broker_and_closes_conns(settings):
    settings.TASK_RUNNER = 'thread'
    settings.THREAD_TASK_MAX_CONCURRENCY = 2
    fake_task = SimpleNamespace(
        name='fake_thread_task',
        apply_async=MagicMock(side_effect=AssertionError('broker must not be called')),
        run=MagicMock(),
    )
    created_threads = []

    def sync_thread(target, daemon, name):
        t = MagicMock()
        t.daemon = daemon
        t.name = name
        t.start.side_effect = target
        created_threads.append(t)
        return t

    with (
        patch.object(task_runner.threading, 'Thread', side_effect=sync_thread),
        patch.object(task_runner, 'close_old_connections') as mock_close,
    ):
        task_runner.enqueue_task(fake_task, 99)

    assert len(created_threads) == 1
    assert created_threads[0].daemon is True
    created_threads[0].start.assert_called_once()
    fake_task.run.assert_called_once_with(99)
    fake_task.apply_async.assert_not_called()
    assert mock_close.call_count == 2


def test_enqueue_task_thread_mode_logs_only_exception_class(settings, caplog):
    settings.TASK_RUNNER = 'thread'
    settings.THREAD_TASK_MAX_CONCURRENCY = 2
    secret_marker = 'SUPER-SECRET-RESUME-CONTENT'
    fake_task = SimpleNamespace(
        name='failing_task',
        apply_async=MagicMock(),
        run=MagicMock(side_effect=RuntimeError(secret_marker)),
    )

    def sync_thread(target, daemon, name):
        t = MagicMock()
        t.start.side_effect = target
        return t

    with (
        caplog.at_level(logging.ERROR),
        patch.object(task_runner.threading, 'Thread', side_effect=sync_thread),
        patch.object(task_runner, 'close_old_connections') as mock_close,
    ):
        task_runner.enqueue_task(fake_task, 7)

    assert 'RuntimeError' in caplog.text
    assert secret_marker not in caplog.text
    assert mock_close.call_count == 2


def test_enqueue_task_thread_mode_respects_concurrency_limit(settings):
    settings.TASK_RUNNER = 'thread'
    settings.THREAD_TASK_MAX_CONCURRENCY = 1

    first_started = threading.Event()
    release_first = threading.Event()
    second_started = threading.Event()
    both_done = threading.Event()
    active_count = 0
    max_active = 0
    count_lock = threading.Lock()
    done_count = 0

    def work(task_id):
        nonlocal active_count, max_active, done_count
        with count_lock:
            active_count += 1
            max_active = max(max_active, active_count)
        if task_id == 1:
            first_started.set()
            release_first.wait(timeout=2)
        else:
            second_started.set()
        with count_lock:
            active_count -= 1
            done_count += 1
            if done_count == 2:
                both_done.set()

    fake_task = SimpleNamespace(name='limited_task', apply_async=MagicMock(), run=work)
    with patch.object(task_runner, 'close_old_connections'):
        task_runner.enqueue_task(fake_task, 1)
        assert first_started.wait(timeout=2)
        task_runner.enqueue_task(fake_task, 2)
        # Second task must wait on the semaphore while task 1 holds it.
        assert not second_started.wait(timeout=0.15)
        release_first.set()
        assert both_done.wait(timeout=2)

    assert max_active == 1


def test_validate_task_runner_guards():
    assert validate_task_runner('celery') == 'celery'
    assert validate_task_runner(' THREAD ') == 'thread'
    with pytest.raises(ImproperlyConfigured):
        validate_task_runner('invalid')


@pytest.mark.parametrize(
    'bad_key',
    [
        '',
        '   ',
        'short',
        'django-insecure-abc12345678901234567890',
        'your-django-secret-key-here',
        'please-change-me-in-production',
    ],
)
def test_validate_secret_key_rejects_weak_in_prod(bad_key):
    with pytest.raises(ImproperlyConfigured) as exc_info:
        validate_secret_key(bad_key, debug=False)
    if bad_key.strip():
        assert bad_key not in str(exc_info.value)


def test_validate_secret_key_allows_strong_and_debug_placeholder():
    strong = 'aB9!xK2#mN4@pQ7&rT1*uV5^wY8(zC3)dF6_gH0-jL'
    assert validate_secret_key(strong, debug=False) == strong
    assert validate_secret_key('your-django-secret-key-here', debug=True)


def test_validate_s3_config_reports_missing_names_without_values():
    secret_val = 'TOP-SECRET-KEY-VALUE'
    with pytest.raises(ImproperlyConfigured) as exc_info:
        validate_s3_config(
            {
                'S3_ACCESS_KEY_ID': secret_val,
                'S3_SECRET_ACCESS_KEY': '',
                'S3_BUCKET_NAME': 'my-bucket',
                'S3_ENDPOINT_URL': '   ',
            }
        )
    message = str(exc_info.value)
    assert 'S3_SECRET_ACCESS_KEY' in message
    assert 'S3_ENDPOINT_URL' in message
    assert 'S3_ACCESS_KEY_ID' not in message
    assert secret_val not in message


def test_build_database_config_ssl_behavior():
    fallback = {'ENGINE': 'django.db.backends.postgresql', 'NAME': 'local'}
    assert build_database_config('', db_ssl_require=True, fallback=fallback) == fallback

    no_ssl = build_database_config(
        'postgres://user:pass@localhost:5432/mydb',
        db_ssl_require=False,
        fallback=fallback,
    )
    assert no_ssl['NAME'] == 'mydb'
    assert no_ssl.get('OPTIONS', {}).get('sslmode') != 'require'

    with_ssl = build_database_config(
        'postgres://user:pass@neon.example/mydb',
        db_ssl_require=True,
        fallback=fallback,
    )
    assert with_ssl.get('OPTIONS', {}).get('sslmode') == 'require'

    url_override = build_database_config(
        'postgres://user:pass@localhost:5432/mydb?sslmode=disable',
        db_ssl_require=True,
        fallback=fallback,
    )
    assert url_override.get('OPTIONS', {}).get('sslmode') == 'disable'


def test_parse_csv_env_strips_and_drops_empty():
    assert parse_csv_env([' https://a.com ', '', '  ', 'https://b.com']) == [
        'https://a.com',
        'https://b.com',
    ]
