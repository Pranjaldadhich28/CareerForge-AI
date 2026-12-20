from config.settings import *  # noqa: F403

# Never touch the real PostgreSQL database during automated tests.
DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': ':memory:',
    }
}
