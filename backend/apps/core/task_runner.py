import logging
import threading

from django.conf import settings
from django.db import close_old_connections

logger = logging.getLogger(__name__)

_semaphore_lock = threading.Lock()
_semaphore_limit: int | None = None
_semaphore: threading.BoundedSemaphore | None = None


def _get_semaphore() -> threading.BoundedSemaphore:
    global _semaphore, _semaphore_limit
    configured_limit = max(1, int(getattr(settings, 'THREAD_TASK_MAX_CONCURRENCY', 2)))
    with _semaphore_lock:
        if _semaphore is None or _semaphore_limit != configured_limit:
            _semaphore = threading.BoundedSemaphore(configured_limit)
            _semaphore_limit = configured_limit
        return _semaphore


def enqueue_task(task, *args) -> None:
    """Dispatch background task via Celery broker or bounded in-process thread."""
    if settings.TASK_RUNNER == 'thread':
        def _run() -> None:
            semaphore = _get_semaphore()
            acquired = False
            try:
                semaphore.acquire()
                acquired = True
                close_old_connections()
                task.run(*args)
            except Exception as exc:
                logger.error(
                    'Background thread task failed (task=%s, error=%s).',
                    getattr(task, 'name', 'unknown'),
                    type(exc).__name__,
                )
            finally:
                if acquired:
                    semaphore.release()
                close_old_connections()

        thread = threading.Thread(
            target=_run,
            daemon=True,
            name=f'task-{getattr(task, "name", "worker")}',
        )
        thread.start()
        return

    task.apply_async(
        args=args,
        retry_policy=settings.CELERY_TASK_PUBLISH_RETRY_POLICY,
    )
