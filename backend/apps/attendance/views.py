from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.assessments.permissions import (
    UserRole,
    get_user_role,
    get_user_school,
    is_platform_admin,
    teacher_can_access_classroom,
)

from .models.attendance_register import AttendanceRegister
from .serializers import AttendanceBulkSerializer, AttendanceRegisterSerializer


def is_admin(user):
    """An application administrator; tenant scope is enforced separately."""
    return get_user_role(user) == UserRole.ADMIN


def teacher_has_lesson_access(user, lesson_session):
    classroom_id = getattr(getattr(lesson_session, "timetable_entry", None), "classroom_id", None)
    return bool(classroom_id and teacher_can_access_classroom(user, classroom_id))


def admin_can_access_lesson(user, lesson_session):
    if not is_admin(user):
        return False
    if is_platform_admin(user):
        return True
    school = get_user_school(user)
    classroom = getattr(getattr(lesson_session, "timetable_entry", None), "classroom", None)
    return bool(school is not None and classroom is not None and classroom.school_id == school.id)


class AttendanceAccessPermission(permissions.BasePermission):
    message = "You do not have permission to access attendance."

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        role = get_user_role(request.user)
        if request.method in permissions.SAFE_METHODS:
            return role in {UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT}
        return role in {UserRole.ADMIN, UserRole.TEACHER}


class AttendanceRegisterViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = AttendanceRegisterSerializer
    permission_classes = [AttendanceAccessPermission]

    def get_queryset(self):
        queryset = AttendanceRegister.objects.select_related(
            "lesson_session__teacher",
            "lesson_session__timetable_entry__classroom",
            "lesson_session__timetable_entry__teacher_subject__subject",
        ).prefetch_related("records__enrollment__student__user")

        user = self.request.user
        role = get_user_role(user)
        if role == UserRole.ADMIN:
            if not is_platform_admin(user):
                school = get_user_school(user)
                if school is None:
                    return queryset.none()
                queryset = queryset.filter(lesson_session__timetable_entry__classroom__school_id=school.id)
        elif role == UserRole.STUDENT:
            queryset = queryset.filter(records__enrollment__student=user.student_profile).distinct()
        elif role == UserRole.TEACHER:
            teacher = getattr(user, "teacher_profile", None)
            if teacher is None:
                return queryset.none()
            queryset = queryset.filter(
                lesson_session__timetable_entry__classroom__school_id=teacher.school_id,
                lesson_session__timetable_entry__classroom__teacher_assignments__teacher_id=teacher.id,
                lesson_session__timetable_entry__classroom__teacher_assignments__is_active=True,
            ).distinct()
        else:
            return queryset.none()

        lesson_session = self.request.query_params.get("lesson_session")
        lesson_date = self.request.query_params.get("lesson_date")
        classroom = self.request.query_params.get("classroom")
        student = self.request.query_params.get("student")
        if lesson_session:
            queryset = queryset.filter(lesson_session_id=lesson_session)
        if lesson_date:
            queryset = queryset.filter(lesson_session__lesson_date=lesson_date)
        if classroom:
            if role == UserRole.TEACHER and not teacher_can_access_classroom(user, classroom):
                return queryset.none()
            queryset = queryset.filter(lesson_session__timetable_entry__classroom_id=classroom)
        if student and role in {UserRole.ADMIN, UserRole.TEACHER}:
            queryset = queryset.filter(records__enrollment__student_id=student).distinct()
        elif student and role == UserRole.STUDENT:
            if str(user.student_profile.id) != str(student):
                return queryset.none()
        return queryset.order_by("-lesson_session__lesson_date")

    @action(detail=False, methods=["post"], url_path="bulk")
    def bulk(self, request):
        serializer = AttendanceBulkSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        lesson = serializer.validated_data["lesson"]
        role = get_user_role(request.user)
        if role == UserRole.ADMIN:
            allowed = admin_can_access_lesson(request.user, lesson)
        else:
            allowed = role == UserRole.TEACHER and teacher_has_lesson_access(request.user, lesson)
        if not allowed:
            return Response(
                {"detail": "You can only record attendance for an authorised classroom."},
                status=status.HTTP_403_FORBIDDEN,
            )
        register = serializer.save()
        return Response(AttendanceRegisterSerializer(register).data)

    @action(detail=True, methods=["post"], url_path="lock")
    def lock(self, request, pk=None):
        register = self.get_object()
        lesson = register.lesson_session
        role = get_user_role(request.user)
        if role == UserRole.ADMIN:
            allowed = admin_can_access_lesson(request.user, lesson)
        else:
            allowed = role == UserRole.TEACHER and teacher_has_lesson_access(request.user, lesson)
        if not allowed:
            return Response(
                {"detail": "You can only lock attendance registers for an authorised classroom."},
                status=status.HTTP_403_FORBIDDEN,
            )
        if register.status != "SUBMITTED":
            return Response({"detail": "Only submitted registers can be locked."}, status=status.HTTP_400_BAD_REQUEST)
        from django.utils import timezone
        register.status = "LOCKED"
        register.locked_at = timezone.now()
        register.save(update_fields=["status", "locked_at", "updated_at"])
        return Response(AttendanceRegisterSerializer(register).data)
