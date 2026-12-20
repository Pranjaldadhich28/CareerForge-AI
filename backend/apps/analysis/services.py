import re

from django.conf import settings

from apps.analysis.prompts import (
    ANALYSIS_RESPONSE_SCHEMA,
    ANALYSIS_SYSTEM_INSTRUCTION,
    ANALYSIS_USER_PROMPT_TEMPLATE,
)
from apps.analysis.providers import (
    AIInvalidResponseError,
    AIProvider,
    get_ai_provider,
)

REQUIRED_RESULT_KEYS = {
    'alignment_score',
    'matched_skills',
    'missing_skills',
    'keywords',
    'suggestions',
    'summary',
}
REQUIRED_SUGGESTION_KEYS = {'section', 'issue', 'improvement'}

_DELIMITER_TAG_PATTERN = re.compile(
    r'<\s*/?\s*(?:RESUME_DATA|JOB_DESCRIPTION_DATA)\s*>',
    flags=re.IGNORECASE,
)


def strip_prompt_delimiters(text: str) -> str:
    """Remove delimiter tags case-insensitively to prevent prompt breakout."""
    return _DELIMITER_TAG_PATTERN.sub('', text)


def _validate_string_list(value, field_name: str) -> list[str]:
    if not isinstance(value, list):
        raise AIInvalidResponseError(f'Field "{field_name}" must be a list.')
    cleaned = []
    for item in value:
        if not isinstance(item, str):
            raise AIInvalidResponseError(
                f'Items in "{field_name}" must be strings.'
            )
        stripped = item.strip()
        if stripped:
            cleaned.append(stripped)
    return cleaned


def validate_analysis_result(data: dict) -> dict:
    """Strictly validate AI JSON structure, types, score range, and list limits."""
    if not isinstance(data, dict):
        raise AIInvalidResponseError('Analysis result must be a JSON object.')

    missing_keys = REQUIRED_RESULT_KEYS - set(data.keys())
    if missing_keys:
        raise AIInvalidResponseError('Analysis result is missing required fields.')

    score = data['alignment_score']
    if isinstance(score, bool) or not isinstance(score, int):
        raise AIInvalidResponseError('alignment_score must be an integer.')
    if not (0 <= score <= 100):
        raise AIInvalidResponseError('alignment_score must be between 0 and 100.')

    matched_skills = _validate_string_list(data['matched_skills'], 'matched_skills')
    missing_skills = _validate_string_list(data['missing_skills'], 'missing_skills')

    keywords = data['keywords']
    if not isinstance(keywords, dict):
        raise AIInvalidResponseError('keywords must be an object.')
    if 'present' not in keywords or 'missing' not in keywords:
        raise AIInvalidResponseError('keywords must include present and missing lists.')
    present_keywords = _validate_string_list(keywords['present'], 'keywords.present')
    missing_keywords = _validate_string_list(keywords['missing'], 'keywords.missing')

    suggestions = data['suggestions']
    if not isinstance(suggestions, list):
        raise AIInvalidResponseError('suggestions must be a list.')
    if len(suggestions) > settings.ANALYSIS_MAX_SUGGESTIONS:
        raise AIInvalidResponseError('suggestions exceeds the maximum allowed count.')

    cleaned_suggestions = []
    for item in suggestions:
        if not isinstance(item, dict):
            raise AIInvalidResponseError('Each suggestion must be an object.')
        if not REQUIRED_SUGGESTION_KEYS.issubset(item.keys()):
            raise AIInvalidResponseError('Suggestion is missing required fields.')
        cleaned_item = {}
        for key in ('section', 'issue', 'improvement'):
            val = item[key]
            if not isinstance(val, str) or not val.strip():
                raise AIInvalidResponseError(
                    f'Suggestion field "{key}" must be a non-empty string.'
                )
            cleaned_item[key] = val.strip()
        cleaned_suggestions.append(cleaned_item)

    summary = data['summary']
    if not isinstance(summary, str) or not summary.strip():
        raise AIInvalidResponseError('summary must be a non-empty string.')

    return {
        'alignment_score': score,
        'matched_skills': matched_skills,
        'missing_skills': missing_skills,
        'keywords': {
            'present': present_keywords,
            'missing': missing_keywords,
        },
        'suggestions': cleaned_suggestions,
        'summary': summary.strip(),
    }


def build_analysis_prompt(resume_text: str, job_description: str) -> str:
    """Sanitize delimiters, truncate resume text, and format user prompt."""
    truncated_resume = resume_text[: settings.RESUME_TEXT_MAX_CHARS]
    safe_resume = strip_prompt_delimiters(truncated_resume)
    safe_jd = strip_prompt_delimiters(job_description)
    return ANALYSIS_USER_PROMPT_TEMPLATE.format(
        resume_text=safe_resume,
        job_description=safe_jd,
    )


def run_resume_analysis(
    resume,
    job_description: str,
    provider: AIProvider | None = None,
) -> tuple[dict, str]:
    """Run structured resume vs JD analysis with one retry on invalid AI JSON."""
    active_provider = provider or get_ai_provider()
    prompt = build_analysis_prompt(resume.extracted_text, job_description)

    last_error = None
    for _attempt in range(2):
        try:
            raw_result = active_provider.generate_structured(
                prompt=prompt,
                schema=ANALYSIS_RESPONSE_SCHEMA,
                system_instruction=ANALYSIS_SYSTEM_INSTRUCTION,
            )
            validated = validate_analysis_result(raw_result)
            return validated, active_provider.model_name
        except AIInvalidResponseError as exc:
            last_error = exc

    raise last_error
