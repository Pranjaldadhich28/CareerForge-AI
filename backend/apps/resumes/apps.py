from django.apps import AppConfig


class ResumesConfig(AppConfig):
    name = 'apps.resumes'

    def ready(self):
        import apps.resumes.signals  # noqa: F401
