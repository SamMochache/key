from rest_framework.permissions import BasePermission

from django.db.models import F

from apps.academics.models import ClassroomTeacherAssignment
from apps.teachers.models import TeacherSubject
from apps.identity.roles import UserRole, get_user_role, get_user_school, is_platform_admin


def _teacher_has_subject_assignment(user, classroom_id, academic_year_id=None, term_id=None):
    """Check a teacher's active, same-school subject assignment for a class."""
    teacher = getattr(user, "teacher_profile", None)
    if teacher is None:
        return False

    assignments = TeacherSubject.objects.filter(
        teacher_id=teacher.id,
        classroom_id=classroom_id,
        classroom__school_id=teacher.school_id,
        academic_year_id=F("classroom__academic_year_id"),
        term_id=F("classroom__term_id"),
        is_active=True,
    )
    if academic_year_id is not None:
        assignments = assignments.filter(academic_year_id=academic_year_id)
    if term_id is not None:
        assignments = assignments.filter(term_id=term_id)
    return assignments.exists()


def teacher_can_access_classroom(user, classroom_id):
    """Return whether a teacher is an active class or subject teacher."""
    if get_user_role(user) != UserRole.TEACHER:
        return False
    teacher = getattr(user, "teacher_profile", None)
    if teacher is None:
        return False

    is_class_teacher = ClassroomTeacherAssignment.objects.filter(
        teacher_id=teacher.id,
        classroom_id=classroom_id,
        classroom__school_id=teacher.school_id,
        is_active=True,
    ).exists()
    return is_class_teacher or _teacher_has_subject_assignment(user, classroom_id)


def teacher_can_access_enrollment(user, enrollment):
    """Return whether a teacher can access this enrollment in its academic period."""
    if get_user_role(user) != UserRole.TEACHER:
        return False
    classroom_id = getattr(enrollment, "classroom_id", None)
    if classroom_id is None:
        return False

    teacher = getattr(user, "teacher_profile", None)
    if teacher is None:
        return False

    academic_year_id = getattr(enrollment, "academic_year_id", None)
    term_id = getattr(enrollment, "term_id", None)
    is_class_teacher = ClassroomTeacherAssignment.objects.filter(
        teacher_id=teacher.id,
        classroom_id=classroom_id,
        classroom__school_id=teacher.school_id,
        classroom__academic_year_id=academic_year_id,
        classroom__term_id=term_id,
        is_active=True,
    ).exists()
    return is_class_teacher or _teacher_has_subject_assignment(
        user,
        classroom_id,
        academic_year_id=academic_year_id,
        term_id=term_id,
    )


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
