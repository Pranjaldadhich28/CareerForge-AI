from django.urls import path

from apps.analysis.views import AnalysisDetailView, AnalysisListCreateView

app_name = 'analysis'

urlpatterns = [
    path('', AnalysisListCreateView.as_view(), name='analysis-list-create'),
    path('<int:pk>/', AnalysisDetailView.as_view(), name='analysis-detail'),
]
