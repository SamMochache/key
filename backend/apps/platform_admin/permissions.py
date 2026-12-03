from rest_framework.permissions import BasePermission

from apps.identity.roles import is_platform_admin


class IsPlatformAdmin(BasePermission):
    message = "Platform administrator access is required."

    def has_permission(self, request, view):
        return is_platform_admin(request.user)
