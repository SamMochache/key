from rest_framework import permissions, status, viewsets
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.assessments.permissions import UserRole, get_user_role, get_user_school
from apps.enrollment.models import Enrollment
from apps.academics.models import ClassroomTeacherAssignment

from .models import BehaviourRecord, Student
from .serializers_behaviour import BehaviourRecordSerializer


class BehaviourRecordPermission(permissions.BasePermission):
    message = "Only authorised school staff can access behaviour records."

    def has_permission(self, request, view):
        return request.user.is_authenticated and get_user_role(request.user) in {UserRole.ADMIN, UserRole.TEACHER}


class BehaviourRecordViewSet(viewsets.ModelViewSet):
    serializer_class = BehaviourRecordSerializer
    permission_classes = [BehaviourRecordPermission]
    http_method_names = ["get", "post", "patch", "put", "delete", "head", "options"]

    def _teacher_can_access_student(self, student):
        teacher = self.request.user.teacher_profile
        return Enrollment.objects.filter(
            student=student,
            classroom__teacher_assignments__teacher=teacher,
            classroom__teacher_assignments__is_active=True,
        ).exists()

    def get_queryset(self):
        user = self.request.user
        role = get_user_role(user)
        school = get_user_school(user)
        queryset = BehaviourRecord.objects.filter(is_deleted=False).select_related(
            "student", "student__user", "recorded_by", "school"
        )
        if role == UserRole.ADMIN:
            if school is None:
                return queryset.none()
            queryset = queryset.filter(school_id=school.id)
        elif role == UserRole.TEACHER:
            queryset = queryset.filter(
                school_id=user.teacher_profile.school_id,
                student__enrollments__classroom__teacher_assignments__teacher=user.teacher_profile,
                student__enrollments__classroom__teacher_assignments__is_active=True,
            ).distinct()
        else:
            return queryset.none()

        student_id = self.request.query_params.get("student")
        if student_id:
            queryset = queryset.filter(student_id=student_id)
        record_type = self.request.query_params.get("record_type")
        if record_type:
            queryset = queryset.filter(record_type=record_type)
        follow_up = self.request.query_params.get("follow_up_status")
        if follow_up:
            queryset = queryset.filter(follow_up_status=follow_up)
        return queryset

    def perform_create(self, serializer):
        student = serializer.validated_data["student"]
        user = self.request.user
        school = get_user_school(user)
        if school is None or student.school_id != school.id:
            raise PermissionDenied("You can only record behaviour for learners in your institution.")
        if get_user_role(user) == UserRole.TEACHER and not self._teacher_can_access_student(student):
            raise PermissionDenied("You can only record behaviour for learners in your assigned classes.")
        serializer.save(school=school, recorded_by=user)

    def perform_update(self, serializer):
        record = self.get_object()
        if get_user_role(self.request.user) == UserRole.TEACHER and record.recorded_by_id != self.request.user.id:
            raise PermissionDenied("Teachers may only edit records they created.")
        serializer.save()

    def destroy(self, request, *args, **kwargs):
        record = self.get_object()
        if get_user_role(request.user) == UserRole.TEACHER and record.recorded_by_id != request.user.id:
            raise PermissionDenied("Teachers may only remove records they created.")
        record.soft_delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
