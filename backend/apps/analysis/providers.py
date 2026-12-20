import json
import logging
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


class GeminiProvider(AIProvider):
    """Google Gemini implementation using the official google-genai SDK."""

    def __init__(self, api_key: str, model_name: str, timeout_seconds: int):
        self.api_key = api_key
        self.model_name = model_name
        self.timeout_seconds = timeout_seconds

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

        timeout_ms = int(self.timeout_seconds * 1000)

        try:
            client = genai.Client(
                api_key=self.api_key,
                http_options=types.HttpOptions(timeout=timeout_ms),
            )
            config = types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type='application/json',
                response_schema=schema,
                temperature=0.2,
            )
            response = client.models.generate_content(
                model=self.model_name,
                contents=prompt,
                config=config,
            )
        except genai_errors.APIError as exc:
            status_code = getattr(exc, 'code', None)
            if status_code == 429 or 'RESOURCE_EXHAUSTED' in str(
                getattr(exc, 'status', '')
            ):
                logger.warning(
                    'Gemini rate limit or quota hit (status=%s).',
                    status_code,
                )
                raise AIRateLimitError(
                    'AI rate limit or quota exceeded. Please try again later.'
                ) from exc
            logger.error('Gemini API error (status=%s).', status_code)
            raise AIProviderError(
                'AI analysis service failed. Please try again later.'
            ) from exc
        except TimeoutError as exc:
            logger.error('Gemini request timed out.')
            raise AIProviderError(
                'AI analysis request timed out. Please try again later.'
            ) from exc
        except Exception as exc:
            logger.error('Gemini provider error (%s).', type(exc).__name__)
            raise AIProviderError(
                'AI analysis service failed. Please try again later.'
            ) from exc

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


def get_ai_provider() -> AIProvider:
    """Instantiate the configured AI provider from Django settings."""
    provider_name = settings.AI_PROVIDER.lower().strip()
    if provider_name == 'gemini':
        return GeminiProvider(
            api_key=settings.GEMINI_API_KEY,
            model_name=settings.GEMINI_MODEL,
            timeout_seconds=settings.AI_REQUEST_TIMEOUT_SECONDS,
        )
    raise AIProviderError('Configured AI provider is not supported.')
