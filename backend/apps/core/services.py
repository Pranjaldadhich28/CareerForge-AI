from django.db.models import Avg, Count, F, Max, OuterRef, Q, Subquery

from apps.analysis.models import Analysis
from apps.interviews.models import InterviewSession

PROGRESS_TREND_LIMIT = 20
RECENT_FEEDBACK_SESSION_LIMIT = 3
MAX_IMPROVEMENT_AREAS = 8

ROUND_DISPLAY_ORDER = (
    InterviewSession.RoundType.HR,
    InterviewSession.RoundType.TECHNICAL,
    InterviewSession.RoundType.PROJECT,
    InterviewSession.RoundType.CODING_APPROACH,
)


def _extract_recent_improvement_areas(feedback_items) -> list[str]:
    """Flatten, case-insensitively deduplicate, and cap improvement areas."""
    seen: set[str] = set()
    areas: list[str] = []

    for feedback in feedback_items:
        if not isinstance(feedback, dict):
            continue
        raw_areas = feedback.get('improvement_areas')
        if not isinstance(raw_areas, list):
            continue
        for item in raw_areas:
            if not isinstance(item, str):
                continue
            cleaned = item.strip()
            if not cleaned:
                continue
            key = cleaned.casefold()
            if key in seen:
                continue
            seen.add(key)
            areas.append(cleaned)
            if len(areas) >= MAX_IMPROVEMENT_AREAS:
                return areas

    return areas


def build_user_progress(user) -> dict:
    """Aggregate read-only interview and analysis progress metrics for one user."""
    completed_interviews_qs = InterviewSession.objects.filter(
        user=user,
        status=InterviewSession.Status.COMPLETED,
        overall_score__isnull=False,
    )

    # 1. Interview trend: last 20 completed sessions, returned oldest -> newest.
    interview_trend_rows = list(
        completed_interviews_qs.order_by(F('completed_at').desc(nulls_last=True), '-id')
        .values('id', 'round_type', 'overall_score', 'question_count', 'completed_at')[
            :PROGRESS_TREND_LIMIT
        ]
    )
    interview_trend_rows.reverse()

    # 2. Per-round summary with deterministic latest_score tie-break (-id).
    latest_score_subquery = Subquery(
        completed_interviews_qs.filter(round_type=OuterRef('round_type'))
        .order_by(F('completed_at').desc(nulls_last=True), '-id')
        .values('overall_score')[:1]
    )
    round_rows = (
        completed_interviews_qs.values('round_type')
        .annotate(
            count=Count('id'),
            average_score=Avg('overall_score'),
            best_score=Max('overall_score'),
            latest_score=latest_score_subquery,
        )
        .order_by('round_type')
    )
    round_map = {row['round_type']: row for row in round_rows}
    by_round = [
        {
            'round_type': round_type,
            'count': round_map[round_type]['count'],
            'average_score': round(float(round_map[round_type]['average_score']), 1),
            'best_score': round_map[round_type]['best_score'],
            'latest_score': round_map[round_type]['latest_score'],
        }
        for round_type in ROUND_DISPLAY_ORDER
        if round_type in round_map
    ]

    # 3. Load feedback JSON only for the 3 most recent completed sessions.
    recent_feedbacks = (
        InterviewSession.objects.filter(
            user=user,
            status=InterviewSession.Status.COMPLETED,
        )
        .order_by(F('completed_at').desc(nulls_last=True), '-id')
        .values_list('feedback', flat=True)[:RECENT_FEEDBACK_SESSION_LIMIT]
    )
    recent_improvement_areas = _extract_recent_improvement_areas(recent_feedbacks)

    # 4. Interview status totals (generating/evaluating intentionally excluded).
    interview_totals = InterviewSession.objects.filter(user=user).aggregate(
        completed=Count('id', filter=Q(status=InterviewSession.Status.COMPLETED)),
        in_progress=Count('id', filter=Q(status=InterviewSession.Status.IN_PROGRESS)),
        failed=Count('id', filter=Q(status=InterviewSession.Status.FAILED)),
    )

    # 5. Analyses trend: last 20 done analyses, returned oldest -> newest.
    analysis_trend_rows = list(
        Analysis.objects.filter(
            user=user,
            status=Analysis.Status.DONE,
            alignment_score__isnull=False,
        )
        .order_by('-created_at', '-id')
        .values('id', 'resume__original_filename', 'alignment_score', 'created_at')[
            :PROGRESS_TREND_LIMIT
        ]
    )
    analysis_trend_rows.reverse()
    analysis_trend = [
        {
            'id': row['id'],
            'resume_filename': row['resume__original_filename'],
            'alignment_score': row['alignment_score'],
            'created_at': row['created_at'],
        }
        for row in analysis_trend_rows
    ]

    # 6. Analyses status totals.
    analysis_totals = Analysis.objects.filter(user=user).aggregate(
        done=Count('id', filter=Q(status=Analysis.Status.DONE)),
        failed=Count('id', filter=Q(status=Analysis.Status.FAILED)),
    )

    latest_interview_score = (
        interview_trend_rows[-1]['overall_score'] if interview_trend_rows else None
    )
    interview_score_change = (
        interview_trend_rows[-1]['overall_score']
        - interview_trend_rows[-2]['overall_score']
        if len(interview_trend_rows) >= 2
        else None
    )
    latest_alignment_score = (
        analysis_trend[-1]['alignment_score'] if analysis_trend else None
    )

    return {
        'summary': {
            'interviews_completed': interview_totals['completed'],
            'analyses_done': analysis_totals['done'],
            'latest_interview_score': latest_interview_score,
            'latest_alignment_score': latest_alignment_score,
            'interview_score_change': interview_score_change,
        },
        'interviews': {
            'trend': interview_trend_rows,
            'by_round': by_round,
            'recent_improvement_areas': recent_improvement_areas,
            'totals': interview_totals,
        },
        'analyses': {
            'trend': analysis_trend,
            'totals': analysis_totals,
        },
    }
