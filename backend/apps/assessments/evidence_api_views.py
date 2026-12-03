from django.core.exceptions import ObjectDoesNotExist
from rest_framework import permissions, viewsets
from rest_framework.exceptions import PermissionDenied

from .evidence_serializers import EvidenceSerializer
from .models import Evidence
from .permissions import UserRole, get_user_role, get_user_school, is_platform_admin


class EvidenceAccessPermission(permissions.BasePermission):
    message = "You do not have permission to access assessment evidence."

    def has_permission(self, request, view):
        role = get_user_role(request.user)
        if role == UserRole.STUDENT:
            return request.method in permissions.SAFE_METHODS
        if role == UserRole.TEACHER:
            return True
        if role == UserRole.ADMIN:
            return True
        return False


class EvidenceViewSet(viewsets.ModelViewSet):
    serializer_class = EvidenceSerializer
    permission_classes = [EvidenceAccessPermission]

    def get_queryset(self):
        queryset = Evidence.objects.select_related(
            "submission__assessment__teacher__school",
            "submission__enrollment__student__user",
            "submission__enrollment__student__school",
            "competency",
            "created_by",
        )
        role = get_user_role(self.request.user)
        if role == UserRole.ADMIN:
            if is_platform_admin(self.request.user):
                return queryset
            school = get_user_school(self.request.user)
            if school is None:
                return queryset.none()
            return queryset.filter(submission__enrollment__student__school=school)

        school = get_user_school(self.request.user)
        if school is None:
            raise PermissionDenied("Your account is not associated with an institution.")

        queryset = queryset.filter(submission__enrollment__student__school=school)
        if role == UserRole.STUDENT:
            return queryset.filter(submission__enrollment__student__user=self.request.user)
        if role == UserRole.TEACHER:
            teacher = getattr(self.request.user, "teacher_profile", None)
            if teacher is None:
                return queryset.none()
            return queryset.filter(submission__assessment__teacher_id=teacher.id)
        return queryset.none()

    def perform_create(self, serializer):
        role = get_user_role(self.request.user)
        if role not in {UserRole.ADMIN, UserRole.TEACHER}:
            raise PermissionDenied("Only teachers and administrators can add evidence.")
        serializer.save(created_by=self.request.user)

    def perform_update(self, serializer):
        self._ensure_staff_owner(serializer.instance)
        serializer.save()

    def perform_destroy(self, instance):
        self._ensure_staff_owner(instance)
        instance.delete()

    def _ensure_staff_owner(self, instance):
        role = get_user_role(self.request.user)
        if role == UserRole.TEACHER:
            try:
                teacher = self.request.user.teacher_profile
            except ObjectDoesNotExist as exc:
                raise PermissionDenied("Teacher profile not found.") from exc
            if instance.submission.assessment.teacher_id != teacher.id:
                raise PermissionDenied("You can only manage evidence for your own assessments.")
            return
        if role != UserRole.ADMIN:
            raise PermissionDenied("Only teachers and administrators can manage evidence.")
        if not is_platform_admin(self.request.user):
            school = get_user_school(self.request.user)
            if school is None or instance.submission.enrollment.student.school_id != school.id:
                raise PermissionDenied("You can only manage evidence from your institution.")
