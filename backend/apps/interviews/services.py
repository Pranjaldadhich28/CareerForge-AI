import re

from django.conf import settings

from apps.analysis.providers import (
    AIInvalidResponseError,
    AIProvider,
    get_ai_provider,
)
from apps.interviews.prompts import (
    EVALUATION_RESPONSE_SCHEMA,
    EVALUATION_SYSTEM_INSTRUCTION,
    EVALUATION_USER_PROMPT_TEMPLATE,
    QUESTION_GEN_RESPONSE_SCHEMA,
    QUESTION_GEN_SYSTEM_INSTRUCTION,
    QUESTION_GEN_USER_PROMPT_TEMPLATE,
)

_INTERVIEW_DELIMITER_PATTERN = re.compile(
    r'<\s*/?\s*(?:RESUME_DATA|JOB_DESCRIPTION_DATA|QA_DATA)\s*>',
    flags=re.IGNORECASE,
)

REQUIRED_EVAL_KEYS = {
    'summary',
    'questions',
    'strengths',
    'improvement_areas',
    'practice_plan',
}
REQUIRED_QUESTION_EVAL_KEYS = {
    'order',
    'score',
    'correct_points',
    'missing_points',
    'incorrect_points',
    'sample_answer',
}


def strip_interview_delimiters(text: str) -> str:
    """Remove prompt delimiter tags case-insensitively to prevent breakout."""
    return _INTERVIEW_DELIMITER_PATTERN.sub('', text)


def _truncate_words(text: str, max_words: int) -> str:
    words = text.split()
    if len(words) <= max_words:
        return text
    return ' '.join(words[:max_words])


def _validate_string_list(value, field_name: str, max_items: int) -> list[str]:
    if not isinstance(value, list):
        raise AIInvalidResponseError(f'Field "{field_name}" must be a list.')
    cleaned = []
    for item in value:
        if not isinstance(item, str):
            raise AIInvalidResponseError(f'Items in "{field_name}" must be strings.')
        stripped = item.strip()
        if stripped:
            cleaned.append(stripped)
    return cleaned[:max_items]


def build_question_gen_prompt(
    resume_text: str,
    job_description: str,
    round_type: str,
    question_count: int,
) -> str:
    truncated_resume = resume_text[: settings.RESUME_TEXT_MAX_CHARS]
    return QUESTION_GEN_USER_PROMPT_TEMPLATE.format(
        question_count=question_count,
        round_type=round_type,
        resume_text=strip_interview_delimiters(truncated_resume),
        job_description=strip_interview_delimiters(job_description),
    )


def build_evaluation_prompt(session, questions) -> str:
    truncated_resume = session.resume.extracted_text[: settings.RESUME_TEXT_MAX_CHARS]
    qa_lines = []
    for q in questions:
        safe_q = strip_interview_delimiters(q.text)
        if q.skipped or not q.answer_text.strip():
            qa_lines.append(
                f'Order: {q.order}\nQuestion: {safe_q}\nStatus: SKIPPED (not answered)'
            )
        else:
            safe_a = strip_interview_delimiters(q.answer_text)
            qa_lines.append(
                f'Order: {q.order}\nQuestion: {safe_q}\nAnswer: {safe_a}'
            )

    return EVALUATION_USER_PROMPT_TEMPLATE.format(
        round_type=session.round_type,
        resume_text=strip_interview_delimiters(truncated_resume),
        job_description=strip_interview_delimiters(session.job_description),
        qa_block='\n\n'.join(qa_lines),
    )


def validate_generated_questions(data: dict, expected_count: int) -> list[str]:
    if not isinstance(data, dict):
        raise AIInvalidResponseError('Question output must be a JSON object.')
    questions = data.get('questions')
    if not isinstance(questions, list):
        raise AIInvalidResponseError('questions must be a list.')
    if len(questions) != expected_count:
        raise AIInvalidResponseError(
            f'Expected {expected_count} questions, received {len(questions)}.'
        )

    cleaned = []
    seen = set()
    for item in questions:
        if not isinstance(item, str) or not item.strip():
            raise AIInvalidResponseError('Each question must be a non-empty string.')
        text = item.strip()
        normalized = ' '.join(text.lower().split())
        if normalized in seen:
            raise AIInvalidResponseError('Duplicate question returned by AI.')
        seen.add(normalized)
        cleaned.append(text)
    return cleaned


def validate_evaluation_result(
    data: dict,
    session_questions,
) -> tuple[dict, int]:
    """Validate evaluation JSON, enforce caps, and compute overall_score."""
    if not isinstance(data, dict):
        raise AIInvalidResponseError('Evaluation output must be a JSON object.')
    missing = REQUIRED_EVAL_KEYS - set(data.keys())
    if missing:
        raise AIInvalidResponseError('Evaluation output is missing required fields.')

    summary = data['summary']
    if not isinstance(summary, str) or not summary.strip():
        raise AIInvalidResponseError('summary must be a non-empty string.')
    cleaned_summary = _truncate_words(
        summary.strip(),
        settings.INTERVIEW_MAX_SUMMARY_WORDS,
    )

    raw_questions = data['questions']
    if not isinstance(raw_questions, list):
        raise AIInvalidResponseError('questions must be a list.')

    skipped_by_order = {
        q.order: (q.skipped or not q.answer_text.strip()) for q in session_questions
    }
    expected_orders = set(skipped_by_order.keys())

    cleaned_questions = []
    seen_orders = set()
    for item in raw_questions:
        if not isinstance(item, dict):
            raise AIInvalidResponseError('Each question evaluation must be an object.')
        if not REQUIRED_QUESTION_EVAL_KEYS.issubset(item.keys()):
            raise AIInvalidResponseError(
                'Question evaluation is missing required fields.'
            )

        order = item['order']
        if isinstance(order, bool) or not isinstance(order, int):
            raise AIInvalidResponseError('Question order must be an integer.')
        if order in seen_orders:
            raise AIInvalidResponseError('Duplicate question order in evaluation.')
        seen_orders.add(order)

        score = item['score']
        if isinstance(score, bool) or not isinstance(score, int):
            raise AIInvalidResponseError('Question score must be an integer.')
        if not (0 <= score <= 10):
            raise AIInvalidResponseError('Question score must be between 0 and 10.')

        # Force skipped questions to score 0 defensively.
        if skipped_by_order.get(order, False):
            score = 0

        sample_answer = item['sample_answer']
        if not isinstance(sample_answer, str) or not sample_answer.strip():
            raise AIInvalidResponseError('sample_answer must be a non-empty string.')

        cleaned_questions.append(
            {
                'order': order,
                'score': score,
                'correct_points': _validate_string_list(
                    item['correct_points'],
                    'correct_points',
                    settings.INTERVIEW_MAX_POINT_ITEMS,
                ),
                'missing_points': _validate_string_list(
                    item['missing_points'],
                    'missing_points',
                    settings.INTERVIEW_MAX_POINT_ITEMS,
                ),
                'incorrect_points': _validate_string_list(
                    item['incorrect_points'],
                    'incorrect_points',
                    settings.INTERVIEW_MAX_POINT_ITEMS,
                ),
                'sample_answer': _truncate_words(
                    sample_answer.strip(),
                    settings.INTERVIEW_MAX_SAMPLE_ANSWER_WORDS,
                ),
            }
        )

    if seen_orders != expected_orders:
        raise AIInvalidResponseError(
            'Evaluation question orders do not match the session.'
        )

    cleaned_questions.sort(key=lambda item: item['order'])

    strengths = _validate_string_list(
        data['strengths'],
        'strengths',
        settings.INTERVIEW_MAX_LIST_ITEMS,
    )
    improvement_areas = _validate_string_list(
        data['improvement_areas'],
        'improvement_areas',
        settings.INTERVIEW_MAX_LIST_ITEMS,
    )

    raw_plan = data['practice_plan']
    if not isinstance(raw_plan, list):
        raise AIInvalidResponseError('practice_plan must be a list.')
    cleaned_plan = []
    for item in raw_plan:
        if not isinstance(item, dict):
            raise AIInvalidResponseError('Each practice_plan item must be an object.')
        focus = item.get('focus')
        action = item.get('action')
        if not isinstance(focus, str) or not focus.strip():
            raise AIInvalidResponseError('practice_plan focus must be a string.')
        if not isinstance(action, str) or not action.strip():
            raise AIInvalidResponseError('practice_plan action must be a string.')
        cleaned_plan.append({'focus': focus.strip(), 'action': action.strip()})
    cleaned_plan = cleaned_plan[: settings.INTERVIEW_MAX_LIST_ITEMS]

    total_questions = len(expected_orders)
    score_sum = sum(q['score'] for q in cleaned_questions)
    overall_score = round((score_sum / (10 * total_questions)) * 100)

    feedback = {
        'summary': cleaned_summary,
        'questions': cleaned_questions,
        'strengths': strengths,
        'improvement_areas': improvement_areas,
        'practice_plan': cleaned_plan,
    }
    return feedback, overall_score


def generate_interview_questions(
    session,
    provider: AIProvider | None = None,
) -> tuple[list[str], str]:
    """Generate distinct interview questions with one retry on invalid JSON."""
    active_provider = provider or get_ai_provider()
    prompt = build_question_gen_prompt(
        resume_text=session.resume.extracted_text,
        job_description=session.job_description,
        round_type=session.round_type,
        question_count=session.question_count,
    )

    last_error = None
    for _attempt in range(2):
        try:
            raw_result = active_provider.generate_structured(
                prompt=prompt,
                schema=QUESTION_GEN_RESPONSE_SCHEMA,
                system_instruction=QUESTION_GEN_SYSTEM_INSTRUCTION,
            )
            questions = validate_generated_questions(raw_result, session.question_count)
            used_model = getattr(
                active_provider,
                'last_model_name',
                active_provider.model_name,
            )
            return questions, used_model
        except AIInvalidResponseError as exc:
            last_error = exc

    raise last_error


def evaluate_interview_session(
    session,
    questions,
    provider: AIProvider | None = None,
) -> tuple[dict, int, str]:
    """Evaluate all session Q&A together with longer interview timeouts."""
    active_provider = provider or get_ai_provider(
        timeout_seconds=settings.INTERVIEW_AI_REQUEST_TIMEOUT_SECONDS,
        total_deadline_seconds=settings.INTERVIEW_AI_TOTAL_DEADLINE_SECONDS,
    )
    prompt = build_evaluation_prompt(session, questions)

    last_error = None
    for _attempt in range(2):
        try:
            raw_result = active_provider.generate_structured(
                prompt=prompt,
                schema=EVALUATION_RESPONSE_SCHEMA,
                system_instruction=EVALUATION_SYSTEM_INSTRUCTION,
            )
            feedback, overall_score = validate_evaluation_result(raw_result, questions)
            used_model = getattr(
                active_provider,
                'last_model_name',
                active_provider.model_name,
            )
            return feedback, overall_score, used_model
        except AIInvalidResponseError as exc:
            last_error = exc

    raise last_error
