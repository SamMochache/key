from django.db import transaction
from django.db.models import Count
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.identity.roles import get_user_school, is_platform_admin
from apps.platform_admin.models import AuditLog, PlatformSetting

from .models import School
from .permissions import SchoolAccessPermission
from .serializers import SchoolSerializer


class SchoolViewSet(viewsets.ModelViewSet):
    """Institution directory with strict school-level tenant isolation."""

    serializer_class = SchoolSerializer
    permission_classes = [SchoolAccessPermission]

    def get_queryset(self):
        queryset = School.objects.annotate(
            student_count=Count("students", distinct=True),
            teacher_count=Count("teachers", distinct=True),
        )
        user = self.request.user

        if is_platform_admin(user):
            return queryset

        school = get_user_school(user)
        if school is not None:
            return queryset.filter(pk=school.id)
        return queryset.none()

    @transaction.atomic
    def perform_create(self, serializer):
        # dict.get(key, fallback()) evaluates fallback() even when the key is
        # present. Resolve platform defaults only when the request omitted a
        # value, avoiding unnecessary database reads during institution setup.
        defaults = {}
        if not serializer.validated_data.get("country"):
            defaults["country"] = _platform_setting("default_country", "Kenya")
        if not serializer.validated_data.get("timezone"):
            defaults["timezone"] = _platform_setting(
                "default_timezone", "Africa/Nairobi"
            )

        school = serializer.save(**defaults)
        AuditLog.objects.create(
            actor=self.request.user,
            school=school,
            action="INSTITUTION_CREATED",
            resource_type="school",
            resource_id=str(school.id),
            metadata={"name": school.name, "short_name": school.short_name},
        )

    @transaction.atomic
    def perform_update(self, serializer):
        school = serializer.save()
        AuditLog.objects.create(
            actor=self.request.user,
            school=school,
            action="INSTITUTION_UPDATED",
            resource_type="school",
            resource_id=str(school.id),
            metadata={"name": school.name, "short_name": school.short_name},
        )

    @transaction.atomic
    def perform_destroy(self, instance):
        school_id = str(instance.id)
        school_name = instance.name
        super().perform_destroy(instance)
        AuditLog.objects.create(
            actor=self.request.user,
            action="INSTITUTION_DELETED",
            resource_type="school",
            resource_id=school_id,
            metadata={"name": school_name},
        )

    @action(detail=False, methods=["get"], url_path="me")
    def me(self, request):
        """Return the authenticated user's own institution."""
        user = request.user
        if is_platform_admin(user):
            return Response(
                {"detail": "Platform administrators do not have a single institution context."},
                status=status.HTTP_403_FORBIDDEN,
            )

        school_context = get_user_school(user)
        if school_context is None:
            return Response(
                {"detail": "Your account is not associated with an institution."},
                status=status.HTTP_403_FORBIDDEN,
            )

        school = self.get_queryset().get(pk=school_context.id)
        return Response(self.get_serializer(school).data)


def _platform_setting(key, fallback):
    setting = PlatformSetting.objects.filter(key=key, is_deleted=False).first()
    if setting is None:
        return fallback
    return setting.value
