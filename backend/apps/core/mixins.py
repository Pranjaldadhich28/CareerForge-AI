class OwnerQuerysetMixin:
    """Restrict view querysets to records owned by the authenticated user."""

    owner_field = 'owner'

    def get_queryset(self):
        queryset = super().get_queryset()
        user = getattr(self.request, 'user', None)
        if not user or not user.is_authenticated:
            return queryset.none()
        return queryset.filter(**{self.owner_field: user})
