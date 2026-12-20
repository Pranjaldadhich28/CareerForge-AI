from django.urls import path

from apps.resumes.views import ResumeDetailView, ResumeListCreateView

app_name = 'resumes'

urlpatterns = [
    path('', ResumeListCreateView.as_view(), name='resume-list-create'),
    path('<int:pk>/', ResumeDetailView.as_view(), name='resume-detail'),
]
