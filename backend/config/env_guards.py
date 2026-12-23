import dj_database_url
from django.core.exceptions import ImproperlyConfigured

VALID_TASK_RUNNERS = ('celery', 'thread')
REQUIRED_S3_ENV_VARS = (
    'S3_ACCESS_KEY_ID',
    'S3_SECRET_ACCESS_KEY',
    'S3_BUCKET_NAME',
    'S3_ENDPOINT_URL',
)
_WEAK_SECRET_SUBSTRINGS = (
    'your-django-secret-key',
    'secret-key-here',
    'change-me',
    'changeme',
    'placeholder',
)


def validate_task_runner(value: str) -> str:
    """Validate TASK_RUNNER is one of the supported execution modes."""
    cleaned = (value or '').strip().lower()
    if cleaned not in VALID_TASK_RUNNERS:
        allowed = ', '.join(VALID_TASK_RUNNERS)
        raise ImproperlyConfigured(f'TASK_RUNNER must be one of: {allowed}.')
    return cleaned


def validate_secret_key(secret_key: str, *, debug: bool) -> str:
    """Reject empty keys always and weak/placeholder keys when DEBUG=False."""
    cleaned = (secret_key or '').strip()
    if not cleaned:
        raise ImproperlyConfigured('DJANGO_SECRET_KEY must not be empty.')

    if not debug:
        lowered = cleaned.lower()
        is_weak = (
            lowered.startswith('django-insecure')
            or len(cleaned) < 16
            or any(token in lowered for token in _WEAK_SECRET_SUBSTRINGS)
        )
        if is_weak:
            raise ImproperlyConfigured(
                'DJANGO_SECRET_KEY is too weak or uses a placeholder value '
                'with DEBUG=False.'
            )
    return cleaned


def validate_s3_config(values: dict[str, str]) -> dict[str, str]:
    """Ensure required S3 variables are set without ever logging their values."""
    cleaned = {key: (values.get(key) or '').strip() for key in REQUIRED_S3_ENV_VARS}
    missing = [key for key in REQUIRED_S3_ENV_VARS if not cleaned[key]]
    if missing:
        raise ImproperlyConfigured(
            f'Missing required S3 storage environment variable(s): '
            f'{", ".join(missing)}.'
        )
    return cleaned


def parse_csv_env(values: list[str]) -> list[str]:
    """Trim whitespace and drop empty entries from CSV env lists."""
    return [item.strip() for item in values if item and item.strip()]


def build_database_config(
    database_url: str,
    *,
    db_ssl_require: bool,
    fallback: dict,
) -> dict:
    """Parse DATABASE_URL when provided, respecting URL sslmode or DB_SSL_REQUIRE."""
    cleaned_url = (database_url or '').strip()
    if not cleaned_url:
        return fallback

    if 'sslmode=' in cleaned_url.lower():
        return dj_database_url.parse(cleaned_url, conn_max_age=0)
    return dj_database_url.parse(
        cleaned_url,
        conn_max_age=0,
        ssl_require=db_ssl_require,
    )
