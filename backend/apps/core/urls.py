from django.urls import path

from apps.core.views import ProgressView

urlpatterns = [
    path('', ProgressView.as_view(), name='progress'),
]
