from django.db.models import Count, Q, Prefetch
from rest_framework import permissions, status, viewsets
from rest_framework.response import Response
from rest_framework.exceptions import ValidationError

from apps.identity.roles import is_platform_admin

from .models import AcademicYear, CambridgeStage, Classroom, ClassroomTeacherAssignment, Curriculum, MontessoriLevel, StageSubject, Subject, Term
from .serializers import (
    AcademicYearSerializer,
    CambridgeStageSerializer,
    ClassroomSerializer,
    CurriculumSerializer,
    MontessoriLevelSerializer,
    StageSubjectSerializer,
    SubjectSerializer,
    TermSerializer,
)


def user_school(user):
    school_admin_profile = getattr(user, "school_admin_profile", None)
    if school_admin_profile is not None and school_admin_profile.is_active:
        return school_admin_profile.school
    teacher_profile = getattr(user, "teacher_profile", None)
    if teacher_profile is not None:
        return teacher_profile.school
    student_profile = getattr(user, "student_profile", None)
    if student_profile is not None:
        return student_profile.school
    return None


def filter_catalog_school(queryset, request, relation):
    """Limit academic catalog records to the current institution."""
    if is_platform_admin(request.user):
        return queryset
    school = user_school(request.user)
    if school is None:
        return queryset.none()
    return queryset.filter(**{relation: school})


def is_admin(user):
    school_admin_profile = getattr(user, "school_admin_profile", None)
    return bool(
        is_platform_admin(user)
        or (school_admin_profile is not None and school_admin_profile.is_active)
    )


def student_classrooms(user):
    student = getattr(user, "student_profile", None)
    if student is None:
        return Classroom.objects.none()
    return Classroom.objects.filter(enrollments__student=student, enrollments__status="ENROLLED").distinct()


class AcademicsAccessPermission(permissions.BasePermission):
    message = "You do not have permission to access academic data."

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.method in permissions.SAFE_METHODS:
            return is_admin(request.user) or user_school(request.user) is not None
        return is_admin(request.user)


class SchoolScopedViewSet(viewsets.ModelViewSet):
    permission_classes = [AcademicsAccessPermission]
    school_field = "school"

    def filter_school(self, queryset):
        if is_platform_admin(self.request.user):
            return queryset
        school = user_school(self.request.user)
        return queryset.filter(**{self.school_field: school})


class AcademicYearViewSet(SchoolScopedViewSet):
    serializer_class = AcademicYearSerializer

    def get_queryset(self):
        queryset = AcademicYear.objects.select_related("school").all()
        if is_admin(self.request.user):
            queryset = self.filter_school(queryset)
        elif getattr(self.request.user, "student_profile", None) is not None:
            queryset = queryset.filter(classrooms__enrollments__student=self.request.user.student_profile).distinct()
        else:
            queryset = self.filter_school(queryset)
        if self.request.query_params.get("current") in {"1", "true", "True"}:
            queryset = queryset.filter(is_current=True)
        return queryset

    def perform_create(self, serializer):
        school = serializer.validated_data.get("school")
        if not is_platform_admin(self.request.user):
            school = user_school(self.request.user)
        serializer.save(school=school)


class TermViewSet(SchoolScopedViewSet):
    serializer_class = TermSerializer
    # Term belongs to AcademicYear; the school scope therefore traverses the relation.
    school_field = "academic_year__school"

    def get_queryset(self):
        queryset = Term.objects.select_related("academic_year", "academic_year__school").all()
        if is_admin(self.request.user):
            queryset = self.filter_school(queryset)
        elif getattr(self.request.user, "student_profile", None) is not None:
            queryset = queryset.filter(classrooms__enrollments__student=self.request.user.student_profile).distinct()
        else:
            queryset = queryset.filter(academic_year__school=user_school(self.request.user))
        if self.request.query_params.get("current") in {"1", "true", "True"}:
            queryset = queryset.filter(is_current=True)
        academic_year = self.request.query_params.get("academic_year")
        if academic_year:
            queryset = queryset.filter(academic_year_id=academic_year)
        return queryset


class CurriculumViewSet(viewsets.ModelViewSet):
    serializer_class = CurriculumSerializer
    permission_classes = [AcademicsAccessPermission]

    def perform_create(self, serializer):
        # School administrators must never have to submit a school ID. Resolve
        # the tenant from the authenticated profile at the write boundary too,
        # rather than relying only on serializer validation.
        if is_platform_admin(self.request.user):
            school = serializer.validated_data.get("school")
            if school is None:
                raise ValidationError({"school": "Select the institution that owns this curriculum."})
        else:
            school = user_school(self.request.user)
            if school is None:
                raise ValidationError({"school": "Your account is not associated with an institution."})
        serializer.save(school=school)

    def get_queryset(self):
        queryset = filter_catalog_school(Curriculum.objects.annotate(subject_count=Count("subjects", distinct=True)).all(), self.request, "school")
        if not is_admin(self.request.user) and getattr(self.request.user, "student_profile", None) is not None:
            stages = student_classrooms(self.request.user).values("cambridge_stage_id")
            queryset = queryset.filter(subjects__stage_subjects__cambridge_stage_id__in=stages).distinct()
        return queryset


class SubjectViewSet(viewsets.ModelViewSet):
    serializer_class = SubjectSerializer
    permission_classes = [AcademicsAccessPermission]

    def get_queryset(self):
        queryset = filter_catalog_school(Subject.objects.select_related("curriculum", "curriculum__school").all(), self.request, "curriculum__school")
        if not is_admin(self.request.user) and getattr(self.request.user, "student_profile", None) is not None:
            stages = student_classrooms(self.request.user).values("cambridge_stage_id")
            queryset = queryset.filter(stage_subjects__cambridge_stage_id__in=stages).distinct()
        curriculum = self.request.query_params.get("curriculum")
        if curriculum:
            queryset = queryset.filter(curriculum_id=curriculum)
        if self.request.query_params.get("active") in {"1", "true", "True"}:
            queryset = queryset.filter(is_active=True)
        search = self.request.query_params.get("search", "").strip()
        if search:
            queryset = queryset.filter(Q(name__icontains=search) | Q(code__icontains=search))
        return queryset


class CambridgeStageViewSet(viewsets.ModelViewSet):
    serializer_class = CambridgeStageSerializer
    permission_classes = [AcademicsAccessPermission]

    def get_queryset(self):
        queryset = filter_catalog_school(CambridgeStage.objects.select_related("programme__curriculum__school").all(), self.request, "programme__curriculum__school")
        if not is_admin(self.request.user) and getattr(self.request.user, "student_profile", None) is not None:
            queryset = queryset.filter(classrooms__enrollments__student=self.request.user.student_profile).distinct()
        if self.request.query_params.get("active") in {"1", "true", "True"}:
            queryset = queryset.filter(is_active=True)
        return queryset


class MontessoriLevelViewSet(viewsets.ModelViewSet):
    serializer_class = MontessoriLevelSerializer
    permission_classes = [AcademicsAccessPermission]

    def get_queryset(self):
        queryset = filter_catalog_school(MontessoriLevel.objects.all(), self.request, "school")
        if not is_admin(self.request.user) and getattr(self.request.user, "student_profile", None) is not None:
            queryset = queryset.filter(classrooms__enrollments__student=self.request.user.student_profile).distinct()
        if self.request.query_params.get("active") in {"1", "true", "True"}:
            queryset = queryset.filter(is_active=True)
        return queryset


class StageSubjectViewSet(viewsets.ModelViewSet):
    serializer_class = StageSubjectSerializer
    permission_classes = [AcademicsAccessPermission]

    def get_queryset(self):
        queryset = filter_catalog_school(StageSubject.objects.select_related("cambridge_stage__programme__curriculum__school", "subject").all(), self.request, "cambridge_stage__programme__curriculum__school")
        if not is_admin(self.request.user) and getattr(self.request.user, "student_profile", None) is not None:
            queryset = queryset.filter(cambridge_stage__classrooms__enrollments__student=self.request.user.student_profile).distinct()
        stage = self.request.query_params.get("stage")
        if stage:
            queryset = queryset.filter(cambridge_stage_id=stage)
        if montessori_level:
            queryset = queryset.filter(montessori_level_id=montessori_level)
        if self.request.query_params.get("active") in {"1", "true", "True"}:
            queryset = queryset.filter(is_active=True)
        return queryset


class ClassroomViewSet(SchoolScopedViewSet):
    serializer_class = ClassroomSerializer

    def get_queryset(self):
        queryset = (
            Classroom.objects
            .select_related("school", "academic_year", "term", "cambridge_stage", "montessori_level")
            .prefetch_related(
                Prefetch(
                    "teacher_assignments",
                    queryset=ClassroomTeacherAssignment.objects.filter(
                        role=ClassroomTeacherAssignment.Role.PRIMARY,
                        is_active=True,
                    ).select_related("teacher__user"),
                )
            )
            .annotate(
                student_count=Count("enrollments__student", filter=Q(enrollments__status="ENROLLED"), distinct=True),
                subject_count=Count("cambridge_stage__stage_subjects", filter=Q(cambridge_stage__stage_subjects__is_active=True), distinct=True),
            )
            .all()
        )
        if not is_admin(self.request.user) and getattr(self.request.user, "student_profile", None) is not None:
            queryset = queryset.filter(enrollments__student=self.request.user.student_profile, enrollments__status="ENROLLED").distinct()
        else:
            queryset = self.filter_school(queryset)
        academic_year = self.request.query_params.get("academic_year")
        term = self.request.query_params.get("term")
        stage = self.request.query_params.get("stage")
        montessori_level = self.request.query_params.get("montessori_level")
        search = self.request.query_params.get("search", "").strip()
        if academic_year:
            queryset = queryset.filter(academic_year_id=academic_year)
        if term:
            queryset = queryset.filter(term_id=term)
        if stage:
            queryset = queryset.filter(cambridge_stage_id=stage)
        if montessori_level:
            queryset = queryset.filter(montessori_level_id=montessori_level)
        if self.request.query_params.get("active") in {"1", "true", "True"}:
            queryset = queryset.filter(is_active=True)
        if search:
            queryset = queryset.filter(Q(name__icontains=search) | Q(code__icontains=search))
        return queryset

    def perform_create(self, serializer):
        school = serializer.validated_data.get("school")
        if not is_platform_admin(self.request.user):
            school = user_school(self.request.user)
        serializer.save(school=school)

    def destroy(self, request, *args, **kwargs):
        classroom = self.get_object()
        classroom.is_active = False
        classroom.save(update_fields=["is_active", "updated_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)
