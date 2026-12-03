from rest_framework import permissions

from apps.identity.roles import get_user_school, is_platform_admin


class SchoolAccessPermission(permissions.BasePermission):
    """School tenancy rules for administrators, staff, students, and parents."""

    message = "You do not have permission to access this institution."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        platform_admin = is_platform_admin(user)
        if request.method in permissions.SAFE_METHODS:
            return get_user_school(user) is not None or platform_admin
        if getattr(view, "action", None) == "create":
            return platform_admin
        return platform_admin or self._is_school_admin(user)

    def has_object_permission(self, request, view, obj):
        user = request.user
        if is_platform_admin(user):
            return True
        school = get_user_school(user)
        if self._is_school_admin(user):
            return request.method in {"PUT", "PATCH"} and school == obj
        return request.method in permissions.SAFE_METHODS and school == obj

    @staticmethod
    def _is_school_admin(user):
        profile = getattr(user, "school_admin_profile", None)
        return bool(profile is not None and profile.is_active)
