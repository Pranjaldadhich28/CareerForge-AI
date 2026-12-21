import json
import logging
import time
from abc import ABC, abstractmethod

from django.conf import settings

logger = logging.getLogger(__name__)


class AIProviderError(Exception):
    """Base error for AI provider failures safe to surface to API callers."""


class AIRateLimitError(AIProviderError):
    """Raised when the AI provider returns a rate-limit or quota error."""


class AIInvalidResponseError(AIProviderError):
    """Raised when the AI provider returns malformed or schema-invalid JSON."""


class AIProvider(ABC):
    """Abstract interface for structured-output AI providers."""

    model_name: str

    @abstractmethod
    def generate_structured(
        self,
        prompt: str,
        schema: dict,
        system_instruction: str | None = None,
    ) -> dict:
        """Return a JSON-decoded dict matching schema."""


def _build_thinking_config(model_name: str, types_module):
    """Return minimal/disabled ThinkingConfig matching the Gemini model family."""
    lowered = model_name.lower()
    if 'gemini-2.5' in lowered:
        return types_module.ThinkingConfig(thinking_budget=0)
    if 'gemini-3' in lowered or 'gemini-4' in lowered:
        return types_module.ThinkingConfig(thinking_level='minimal')
    return None


def _is_thinking_rejection(exc: Exception) -> bool:
    """Return True if a 400 APIError appears caused by unsupported thinking_config."""
    if getattr(exc, 'code', None) != 400:
        return False
    return 'thinking' in str(exc).lower()


def _is_rate_limit(exc: Exception) -> bool:
    """Return True if an APIError represents HTTP 429 or RESOURCE_EXHAUSTED."""
    return getattr(exc, 'code', None) == 429 or 'RESOURCE_EXHAUSTED' in str(
        getattr(exc, 'status', '')
    )


class GeminiProvider(AIProvider):
    """Google Gemini implementation using the official google-genai SDK."""

    def __init__(
        self,
        api_key: str,
        model_name: str,
        timeout_seconds: int,
        fallback_models: tuple[str, ...] | list[str] = (),
        max_retries: int = 2,
        backoff_seconds: tuple[float, ...] | list[float] = (2, 4),
        total_deadline_seconds: int = 75,
    ):
        self.api_key = api_key
        self.model_name = model_name
        self.last_model_name = model_name
        self.timeout_seconds = timeout_seconds
        cleaned_fallbacks = []
        for candidate in fallback_models:
            name = candidate.strip()
            if name and name != model_name and name not in cleaned_fallbacks:
                cleaned_fallbacks.append(name)
        self.fallback_models = tuple(cleaned_fallbacks)
        self.max_retries = max_retries
        self.backoff_seconds = tuple(backoff_seconds)
        self.total_deadline_seconds = total_deadline_seconds

    def _call_single_model(
        self,
        genai_module,
        types_module,
        genai_errors,
        model_name: str,
        prompt: str,
        schema: dict,
        system_instruction: str | None,
        timeout_seconds: float,
    ):
        timeout_ms = max(1000, int(timeout_seconds * 1000))
        client = genai_module.Client(
            api_key=self.api_key,
            http_options=types_module.HttpOptions(timeout=timeout_ms),
        )
        thinking_config = _build_thinking_config(model_name, types_module)

        config_kwargs = {
            'system_instruction': system_instruction,
            'response_mime_type': 'application/json',
            'response_schema': schema,
            'temperature': 0.2,
        }
        if thinking_config is not None:
            config_kwargs['thinking_config'] = thinking_config

        try:
            return client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types_module.GenerateContentConfig(**config_kwargs),
            )
        except genai_errors.APIError as exc:
            if thinking_config is not None and _is_thinking_rejection(exc):
                logger.warning(
                    'Gemini thinking_config rejected (model=%s, status=%s). '
                    'Retrying without thinking_config.',
                    model_name,
                    getattr(exc, 'code', None),
                )
                config_kwargs.pop('thinking_config', None)
                return client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=types_module.GenerateContentConfig(**config_kwargs),
                )
            raise

    def _parse_response(self, response) -> dict:
        raw_text = getattr(response, 'text', None)
        if not raw_text or not isinstance(raw_text, str):
            raise AIInvalidResponseError('AI returned an empty response.')

        try:
            parsed = json.loads(raw_text)
        except json.JSONDecodeError as exc:
            raise AIInvalidResponseError('AI returned invalid JSON.') from exc

        if not isinstance(parsed, dict):
            raise AIInvalidResponseError('AI response must be a JSON object.')

        return parsed

    def generate_structured(
        self,
        prompt: str,
        schema: dict,
        system_instruction: str | None = None,
    ) -> dict:
        if not self.api_key:
            raise AIProviderError('AI service is not configured.')

        from google import genai
        from google.genai import errors as genai_errors
        from google.genai import types

        self.last_model_name = self.model_name
        deadline = time.monotonic() + self.total_deadline_seconds
        model_plan = [(self.model_name, 1 + self.max_retries)] + [
            (fb_model, 1) for fb_model in self.fallback_models
        ]
        overall_attempt = 0

        for model_name, max_model_attempts in model_plan:
            for model_attempt in range(max_model_attempts):
                remaining = deadline - time.monotonic()
                if remaining <= 1:
                    logger.warning(
                        'Gemini overall deadline reached before attempt '
                        '(model=%s, attempt=%s).',
                        model_name,
                        overall_attempt + 1,
                    )
                    raise AIProviderError(
                        'AI analysis service is busy right now. '
                        'Please try again later.'
                    )

                overall_attempt += 1
                attempt_timeout = min(self.timeout_seconds, remaining)

                try:
                    response = self._call_single_model(
                        genai_module=genai,
                        types_module=types,
                        genai_errors=genai_errors,
                        model_name=model_name,
                        prompt=prompt,
                        schema=schema,
                        system_instruction=system_instruction,
                        timeout_seconds=attempt_timeout,
                    )
                    parsed = self._parse_response(response)
                    self.last_model_name = model_name
                    return parsed
                except AIInvalidResponseError:
                    self.last_model_name = model_name
                    raise
                except genai_errors.APIError as exc:
                    status_code = getattr(exc, 'code', None)
                    logger.warning(
                        'Gemini attempt failed (model=%s, status=%s, attempt=%s).',
                        model_name,
                        status_code,
                        overall_attempt,
                    )
                    if _is_rate_limit(exc):
                        raise AIRateLimitError(
                            'AI rate limit or quota exceeded. Please try again later.'
                        ) from exc
                    if status_code == 503:
                        has_more_retries = model_attempt < max_model_attempts - 1
                        if has_more_retries:
                            delay = (
                                self.backoff_seconds[model_attempt]
                                if model_attempt < len(self.backoff_seconds)
                                else self.backoff_seconds[-1]
                                if self.backoff_seconds
                                else 0
                            )
                            if delay > 0:
                                if time.monotonic() + delay >= deadline:
                                    raise AIProviderError(
                                        'AI analysis service is busy right now. '
                                        'Please try again later.'
                                    ) from exc
                                time.sleep(delay)
                            continue
                        break
                    if status_code == 504:
                        # Do not retry 504 on the same model; move to fallback.
                        break
                    # 400, 401, 403, 404, and other non-retryable errors: fail fast.
                    raise AIProviderError(
                        'AI analysis service failed. Please try again later.'
                    ) from exc
                except TimeoutError:
                    logger.warning(
                        'Gemini attempt failed (model=%s, status=%s, attempt=%s).',
                        model_name,
                        'timeout',
                        overall_attempt,
                    )
                    # Do not retry timeout on the same model; move to fallback.
                    break
                except Exception as exc:
                    logger.warning(
                        'Gemini attempt failed (model=%s, status=%s, attempt=%s).',
                        model_name,
                        type(exc).__name__,
                        overall_attempt,
                    )
                    raise AIProviderError(
                        'AI analysis service failed. Please try again later.'
                    ) from exc

        raise AIProviderError(
            'AI analysis service is busy right now. Please try again later.'
        )


def get_ai_provider(
    timeout_seconds: int | None = None,
    total_deadline_seconds: int | None = None,
) -> AIProvider:
    """Instantiate a fresh configured AI provider on every call."""
    provider_name = settings.AI_PROVIDER.lower().strip()
    if provider_name == 'gemini':
        return GeminiProvider(
            api_key=settings.GEMINI_API_KEY,
            model_name=settings.GEMINI_MODEL,
            timeout_seconds=(
                timeout_seconds
                if timeout_seconds is not None
                else settings.AI_REQUEST_TIMEOUT_SECONDS
            ),
            fallback_models=settings.GEMINI_FALLBACK_MODELS,
            max_retries=settings.AI_RETRY_MAX_RETRIES,
            backoff_seconds=settings.AI_RETRY_BACKOFF_SECONDS,
            total_deadline_seconds=(
                total_deadline_seconds
                if total_deadline_seconds is not None
                else settings.AI_TOTAL_DEADLINE_SECONDS
            ),
        )
    raise AIProviderError('Configured AI provider is not supported.')
