from rest_framework.permissions import BasePermission

from apps.academics.models import ClassroomTeacherAssignment
from apps.identity.roles import UserRole, get_user_role, get_user_school, is_platform_admin


def teacher_can_access_classroom(user, classroom_id):
    """Return whether a teacher has an active assignment to a classroom."""
    if get_user_role(user) != UserRole.TEACHER:
        return False
    teacher = getattr(user, "teacher_profile", None)
    if teacher is None:
        return False
    return ClassroomTeacherAssignment.objects.filter(
        teacher_id=teacher.id,
        classroom_id=classroom_id,
        classroom__school_id=teacher.school_id,
        is_active=True,
    ).exists()


def teacher_can_access_enrollment(user, enrollment):
    """Return whether a teacher is assigned to the enrollment's classroom.

    Classrooms are already scoped to an academic year and term, so checking the
    active classroom assignment also enforces the correct academic period.
    """
    if get_user_role(user) != UserRole.TEACHER:
        return False
    classroom_id = getattr(enrollment, "classroom_id", None)
    return classroom_id is not None and teacher_can_access_classroom(user, classroom_id)


class AdminOnly(BasePermission):
    def has_permission(self, request, view):
        return get_user_role(request.user) == UserRole.ADMIN


class TeacherOrAdmin(BasePermission):
    def has_permission(self, request, view):
        return get_user_role(request.user) in {UserRole.ADMIN, UserRole.TEACHER}


class AssessmentAccessPermission(BasePermission):
    """Teachers/admins manage assessments; students may only read them."""

    def has_permission(self, request, view):
        role = get_user_role(request.user)
        if role in {UserRole.ADMIN, UserRole.TEACHER}:
            return True
        return role == UserRole.STUDENT and request.method in {"GET", "HEAD", "OPTIONS"}


class SubmissionAccessPermission(BasePermission):
    """Teachers/admins manage submissions; students create/update their own."""

    def has_permission(self, request, view):
        role = get_user_role(request.user)
        if role in {UserRole.ADMIN, UserRole.TEACHER}:
            return True
        return role == UserRole.STUDENT and request.method in {
            "GET", "POST", "PUT", "PATCH", "HEAD", "OPTIONS"
        }


class EvaluationAccessPermission(BasePermission):
    """Teachers/admins manage grades; learners may only read published results."""

    def has_permission(self, request, view):
        role = get_user_role(request.user)
        if role in {UserRole.ADMIN, UserRole.TEACHER}:
            return True
        return role == UserRole.STUDENT and request.method in {"GET", "HEAD", "OPTIONS"}


class AssessmentQuestionAccessPermission(BasePermission):
    """Teachers/admins manage quiz questions; students read published quiz questions."""

    def has_permission(self, request, view):
        role = get_user_role(request.user)
        if role in {UserRole.ADMIN, UserRole.TEACHER}:
            return True
        return role == UserRole.STUDENT and request.method in {"GET", "HEAD", "OPTIONS"}
