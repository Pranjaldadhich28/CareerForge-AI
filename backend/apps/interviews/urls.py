from django.urls import path

from apps.interviews.views import (
    InterviewAnswerView,
    InterviewDetailView,
    InterviewFinishView,
    InterviewListCreateView,
)

app_name = 'interviews'

urlpatterns = [
    path('', InterviewListCreateView.as_view(), name='interview-list-create'),
    path('<int:pk>/', InterviewDetailView.as_view(), name='interview-detail'),
    path('<int:pk>/answer/', InterviewAnswerView.as_view(), name='interview-answer'),
    path('<int:pk>/finish/', InterviewFinishView.as_view(), name='interview-finish'),
]
