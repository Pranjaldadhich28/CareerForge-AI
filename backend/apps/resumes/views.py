from rest_framework import generics
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated

from apps.core.mixins import OwnerQuerysetMixin
from apps.resumes.models import Resume
from apps.resumes.serializers import (
    ResumeDetailSerializer,
    ResumeListSerializer,
    ResumeUploadSerializer,
)


class ResumeListCreateView(OwnerQuerysetMixin, generics.ListCreateAPIView):
    """List the authenticated user's resumes or upload a new PDF resume."""

    queryset = Resume.objects.all()
    owner_field = 'user'
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]

    def get_serializer_class(self):
        if self.request.method == 'POST':
            return ResumeUploadSerializer
        return ResumeListSerializer


class ResumeDetailView(OwnerQuerysetMixin, generics.RetrieveDestroyAPIView):
    """Retrieve or delete a single resume owned by the authenticated user."""

    queryset = Resume.objects.all()
    owner_field = 'user'
    permission_classes = [IsAuthenticated]
    serializer_class = ResumeDetailSerializer
