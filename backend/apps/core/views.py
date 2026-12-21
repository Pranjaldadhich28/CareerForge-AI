from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.services import build_user_progress


class ProgressView(APIView):
    """Return read-only progress metrics scoped to the authenticated user."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(build_user_progress(request.user))
