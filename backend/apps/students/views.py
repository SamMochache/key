from django.conf import settings
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.assessments.permissions import UserRole, get_user_role, get_user_school, teacher_can_access_enrollment
from apps.enrollment.models import Enrollment
from core.constants.enrollment import EnrollmentStatus

from .models import Student
from .serializers import StudentSerializer


REPORTABLE_ENROLLMENT_STATUSES = [
    EnrollmentStatus.ENROLLED,
    EnrollmentStatus.PROMOTED,
    EnrollmentStatus.TRANSFERRED,
    EnrollmentStatus.WITHDRAWN,
    EnrollmentStatus.GRADUATED,
]


class StudentAccessPermission(permissions.BasePermission):
    message = "You do not have permission to access this student."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        role = get_user_role(user)
        if getattr(view, "action", None) == "photo":
            return role == UserRole.ADMIN
        if request.method in permissions.SAFE_METHODS:
            return role in {UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT}
        return role in {UserRole.ADMIN, UserRole.TEACHER}

    def has_object_permission(self, request, view, obj):
        if getattr(view, "action", None) == "photo":
            school = get_user_school(request.user)
            return get_user_role(request.user) == UserRole.ADMIN and (school is None or obj.school_id == school.id)
        user = request.user
        role = get_user_role(user)
        school = get_user_school(user)

        if role == UserRole.ADMIN:
            return school is None or obj.school_id == school.id

        if role == UserRole.STUDENT:
            return request.method in permissions.SAFE_METHODS and obj.pk == user.student_profile.pk

        if role == UserRole.TEACHER:
            if obj.school_id != user.teacher_profile.school_id:
                return False
            return obj.enrollments.filter(
                classroom__teacher_assignments__teacher=user.teacher_profile,
                classroom__teacher_assignments__is_active=True,
            ).exists()

        return False


class StudentViewSet(viewsets.ModelViewSet):
    """Student directory with institution, teacher, and enrollment isolation."""

    serializer_class = StudentSerializer
    permission_classes = [StudentAccessPermission]

    def get_queryset(self):
        queryset = Student.objects.select_related("user", "school").all()
        user = self.request.user
        role = get_user_role(user)
        school = get_user_school(user)

        if role == UserRole.ADMIN:
            if school is not None:
                queryset = queryset.filter(school_id=school.id)
        elif role == UserRole.TEACHER:
            queryset = queryset.filter(
                school_id=user.teacher_profile.school_id,
                enrollments__classroom__teacher_assignments__teacher=user.teacher_profile,
                enrollments__classroom__teacher_assignments__is_active=True,
            ).distinct()
        elif role == UserRole.STUDENT:
            queryset = queryset.filter(pk=user.student_profile.pk)
        else:
            return queryset.none()

        search = self.request.query_params.get("search", "").strip()
        if search:
            from django.db.models import Q

            queryset = queryset.filter(
                Q(user__first_name__icontains=search)
                | Q(user__last_name__icontains=search)
                | Q(user__email__icontains=search)
                | Q(admission_number__icontains=search)
            )

        gender = self.request.query_params.get("gender", "").strip()
        if gender:
            queryset = queryset.filter(gender=gender)

        active = self.request.query_params.get("is_active")
        if active in {"true", "false"}:
            queryset = queryset.filter(is_active=active == "true")

        academic_year = self.request.query_params.get("academic_year", "").strip()
        term = self.request.query_params.get("term", "").strip()
        if academic_year or term:
            enrollment_filter = {"status__in": REPORTABLE_ENROLLMENT_STATUSES}
            if academic_year:
                enrollment_filter["academic_year_id"] = academic_year
            if term:
                enrollment_filter["term_id"] = term
            queryset = queryset.filter(enrollments__in=Enrollment.objects.filter(**enrollment_filter)).distinct()

        return queryset

    @action(detail=True, methods=["post", "delete"], url_path="photo")
    def photo(self, request, pk=None):
        """Manage a student's photo; only an administrator of that institution can do so."""
        student = self.get_object()
        if not settings.DEBUG and not getattr(settings, "MEDIA_STORAGE_CONFIGURED", False):
            return Response(
                {"detail": "Image storage is not configured. Configure private object storage before uploading photos."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        if request.method == "DELETE":
            if student.photo:
                student.photo.delete(save=False)
                student.photo = None
                student.save(update_fields=["photo", "updated_at"])
            return Response(self.get_serializer(student).data)

        upload = request.FILES.get("photo")
        if upload is None:
            return Response({"photo": "Choose an image to upload."}, status=status.HTTP_400_BAD_REQUEST)
        if upload.size > 5 * 1024 * 1024:
            return Response({"photo": "Image must be 5 MB or smaller."}, status=status.HTTP_400_BAD_REQUEST)
        try:
            from PIL import Image
            image = Image.open(upload)
            if image.format not in {"JPEG", "PNG", "WEBP"}:
                raise ValueError("Use a JPG, PNG, or WebP image.")
            if image.width > 4096 or image.height > 4096:
                raise ValueError("Image dimensions must not exceed 4096 × 4096 pixels.")
            image.verify()
            upload.seek(0)
        except Exception as exc:
            return Response({"photo": str(exc) or "The uploaded file is not a valid image."}, status=status.HTTP_400_BAD_REQUEST)

        previous_photo_name = student.photo.name if student.photo else None
        student.photo = upload
        student.save(update_fields=["photo", "updated_at"])
        if previous_photo_name:
            from django.core.files.storage import default_storage
            default_storage.delete(previous_photo_name)
        return Response(self.get_serializer(student).data)
