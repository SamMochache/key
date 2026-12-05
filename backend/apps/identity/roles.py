"""Central role and institution resolution for KEY authorization.

A Django staff flag is not, by itself, sufficient to grant
platform-wide application access. Institution-linked profiles take precedence.
"""
from django.core.exceptions import ObjectDoesNotExist


class UserRole:
    ADMIN = "admin"
    TEACHER = "teacher"
    PARENT = "parent"
    STUDENT = "student"
    USER = "user"


_PROFILE_RELATIONS = (
    "school_admin_profile",
    "teacher_profile",
    "parent_profile",
    "student_profile",
)


def _profile(user, relation):
    if user is None:
        return None
    try:
        return getattr(user, relation, None)
    except ObjectDoesNotExist:
        return None


def is_platform_admin(user):
    """Return True only for superusers or unassociated platform staff.

    Staff flags are also used for institution accounts that need Django admin
    compatibility. An institution-linked account must never gain cross-school
    access merely because its staff flag is set.
    """
    if user is None or not getattr(user, "is_authenticated", False):
        return False
    if user.is_superuser:
        return True
    if not user.is_staff:
        return False
    return all(_profile(user, relation) is None for relation in _PROFILE_RELATIONS)


def get_user_institution(user):
    """Return the institution attached to an account, including inactive profiles."""
    for relation in _PROFILE_RELATIONS:
        profile = _profile(user, relation)
        if profile is not None:
            return getattr(profile, "school", None)
    return None


def is_institution_access_allowed(user):
    """Fail closed when an institution account is linked to an inactive school."""
    if user is None or not getattr(user, "is_authenticated", False):
        return False
    if is_platform_admin(user):
        return True
    school = get_user_institution(user)
    if school is None:
        return True
    if not school.is_active or getattr(school, "is_deleted", False):
        return False
    school_admin = _profile(user, "school_admin_profile")
    if school_admin is not None and not school_admin.is_active:
        return False
    return True


def get_user_role(user):
    """Resolve the most specific active application role for an authenticated user."""
    if user is None or not getattr(user, "is_authenticated", False):
        return UserRole.USER

    if not is_institution_access_allowed(user):
        return UserRole.USER

    school_admin = _profile(user, "school_admin_profile")
    if school_admin is not None and school_admin.is_active:
        return UserRole.ADMIN

    if is_platform_admin(user):
        return UserRole.ADMIN

    # Institution-linked roles take precedence over the ordinary staff flag.
    if _profile(user, "teacher_profile") is not None:
        return UserRole.TEACHER
    if _profile(user, "parent_profile") is not None:
        return UserRole.PARENT
    if _profile(user, "student_profile") is not None:
        return UserRole.STUDENT

    # Includes inactive school administrators and unassociated non-staff users.
    return UserRole.USER


def get_user_school(user):
    """Return the institution context for an institution-linked user."""
    if is_platform_admin(user):
        return None
    if not is_institution_access_allowed(user):
        return None

    school_admin = _profile(user, "school_admin_profile")
    if school_admin is not None and school_admin.is_active:
        return school_admin.school

    role = get_user_role(user)
    if role == UserRole.TEACHER:
        return _profile(user, "teacher_profile").school
    if role == UserRole.PARENT:
        return _profile(user, "parent_profile").school
    if role == UserRole.STUDENT:
        return _profile(user, "student_profile").school
    return None
