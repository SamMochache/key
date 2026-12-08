from django.db import transaction
from rest_framework import serializers

from apps.identity.roles import get_user_school, is_platform_admin
from apps.teachers.models import Teacher
from apps.schools.models import School

from .models import AcademicYear, CambridgeStage, Classroom, ClassroomTeacherAssignment, Curriculum, MontessoriLevel, Programme, StageSubject, Subject, Term


def _request_user_school(serializer):
    request = serializer.context.get("request")
    user = getattr(request, "user", None)
    return get_user_school(user)


def _is_platform_admin(serializer):
    request = serializer.context.get("request")
    user = getattr(request, "user", None)
    return is_platform_admin(user)


class AcademicYearSerializer(serializers.ModelSerializer):
    school_name = serializers.CharField(source="school.name", read_only=True)

    class Meta:
        model = AcademicYear
        fields = ["id", "school", "school_name", "name", "start_date", "end_date", "is_current", "is_active", "created_at", "updated_at"]
        read_only_fields = ["id", "school_name", "created_at", "updated_at"]

    def validate(self, attrs):
        start_date = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end_date = attrs.get("end_date", getattr(self.instance, "end_date", None))
        school = attrs.get("school", getattr(self.instance, "school", None))
        user_school = _request_user_school(self)
        if not _is_platform_admin(self) and user_school is not None and school is not None and school.id != user_school.id:
            raise serializers.ValidationError({"school": "Academic years must belong to your institution."})
        if start_date and end_date and start_date > end_date:
            raise serializers.ValidationError({"end_date": "End date must be on or after the start date."})
        if attrs.get("is_current") and attrs.get("is_active") is False:
            raise serializers.ValidationError({"is_current": "An inactive academic year cannot be current."})
        return attrs


class TermSerializer(serializers.ModelSerializer):
    academic_year_name = serializers.CharField(source="academic_year.name", read_only=True)

    class Meta:
        model = Term
        fields = ["id", "academic_year", "academic_year_name", "term_number", "start_date", "end_date", "is_current", "is_active", "created_at", "updated_at"]
        read_only_fields = ["id", "academic_year_name", "created_at", "updated_at"]

    def validate(self, attrs):
        academic_year = attrs.get("academic_year", getattr(self.instance, "academic_year", None))
        start_date = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end_date = attrs.get("end_date", getattr(self.instance, "end_date", None))
        user_school = _request_user_school(self)
        if not _is_platform_admin(self) and user_school is not None and academic_year is not None and academic_year.school_id != user_school.id:
            raise serializers.ValidationError({"academic_year": "Terms must belong to your institution."})
        if self.instance is None and academic_year and not academic_year.is_active:
            raise serializers.ValidationError({"academic_year": "Terms cannot be assigned to an inactive academic year."})
        if start_date and end_date and start_date > end_date:
            raise serializers.ValidationError({"end_date": "End date must be on or after the start date."})
        if attrs.get("is_current") and attrs.get("is_active") is False:
            raise serializers.ValidationError({"is_current": "An inactive term cannot be current."})
        return attrs


class CurriculumSerializer(serializers.ModelSerializer):
    school = serializers.PrimaryKeyRelatedField(queryset=School.objects.all(), required=False, allow_null=True)
    school_name = serializers.CharField(source="school.name", read_only=True)
    subject_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Curriculum
        fields = ["id", "school", "school_name", "name", "description", "version", "is_active", "subject_count", "created_at", "updated_at"]
        read_only_fields = ["id", "school_name", "subject_count", "created_at", "updated_at"]

    def validate(self, attrs):
        school = attrs.get("school", getattr(self.instance, "school", None))
        if not _is_platform_admin(self):
            current_school = _request_user_school(self)
            if current_school is None:
                raise serializers.ValidationError({"school": "Your account is not associated with an institution."})
            if school is not None and school.id != current_school.id:
                raise serializers.ValidationError({"school": "Curricula must belong to your institution."})
            attrs["school"] = current_school
        elif school is None:
            raise serializers.ValidationError({"school": "Select the institution that owns this curriculum."})
        return attrs


class ProgrammeSerializer(serializers.ModelSerializer):
    curriculum_name = serializers.CharField(source="curriculum.name", read_only=True)

    class Meta:
        model = Programme
        fields = ["id", "curriculum", "curriculum_name", "name", "description", "display_order", "is_active", "created_at", "updated_at"]
        read_only_fields = ["id", "curriculum_name", "created_at", "updated_at"]

    def validate_curriculum(self, curriculum):
        if not _is_platform_admin(self) and curriculum.school_id != getattr(_request_user_school(self), "id", None):
            raise serializers.ValidationError("The curriculum must belong to your institution.")
        return curriculum


class SubjectSerializer(serializers.ModelSerializer):
    curriculum_name = serializers.CharField(source="curriculum.name", read_only=True)

    class Meta:
        model = Subject
        fields = ["id", "curriculum", "curriculum_name", "name", "code", "description", "is_core", "display_order", "is_active", "created_at", "updated_at"]
        read_only_fields = ["id", "curriculum_name", "created_at", "updated_at"]

    def validate_curriculum(self, curriculum):
        if not _is_platform_admin(self) and curriculum.school_id != getattr(_request_user_school(self), "id", None):
            raise serializers.ValidationError("The curriculum must belong to your institution.")
        return curriculum


class CambridgeStageSerializer(serializers.ModelSerializer):
    programme_name = serializers.CharField(source="programme.name", read_only=True)

    class Meta:
        model = CambridgeStage
        fields = ["id", "programme", "programme_name", "name", "stage_number", "display_order", "is_active", "created_at", "updated_at"]
        read_only_fields = ["id", "programme_name", "created_at", "updated_at"]

    def validate_programme(self, programme):
        if not _is_platform_admin(self) and programme.curriculum.school_id != getattr(_request_user_school(self), "id", None):
            raise serializers.ValidationError("The programme must belong to your institution.")
        return programme


class MontessoriLevelSerializer(serializers.ModelSerializer):
    school = serializers.PrimaryKeyRelatedField(queryset=School.objects.all(), required=False, allow_null=True)
    school_name = serializers.CharField(source="school.name", read_only=True)

    class Meta:
        model = MontessoriLevel
        fields = ["id", "school", "school_name", "name", "code", "minimum_age", "maximum_age", "description", "display_order", "is_active", "created_at", "updated_at"]
        read_only_fields = ["id", "school_name", "created_at", "updated_at"]

    def validate(self, attrs):
        school = attrs.get("school", getattr(self.instance, "school", None))
        if not _is_platform_admin(self):
            current_school = _request_user_school(self)
            if current_school is None:
                raise serializers.ValidationError({"school": "Your account is not associated with an institution."})
            if school is not None and school.id != current_school.id:
                raise serializers.ValidationError({"school": "Montessori levels must belong to your institution."})
            attrs["school"] = current_school
        elif school is None:
            raise serializers.ValidationError({"school": "Select the institution that owns this level."})
        return attrs


class StageSubjectSerializer(serializers.ModelSerializer):
    stage_name = serializers.CharField(source="cambridge_stage.name", read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)

    class Meta:
        model = StageSubject
        fields = ["id", "cambridge_stage", "stage_name", "subject", "subject_name", "weekly_lessons", "is_core", "display_order", "is_active", "created_at", "updated_at"]
        read_only_fields = ["id", "stage_name", "subject_name", "created_at", "updated_at"]

    def validate(self, attrs):
        stage = attrs.get("cambridge_stage", getattr(self.instance, "cambridge_stage", None))
        subject = attrs.get("subject", getattr(self.instance, "subject", None))
        stage_school_id = stage.programme.curriculum.school_id if stage else None
        subject_school_id = subject.curriculum.school_id if subject else None
        if stage_school_id != subject_school_id:
            raise serializers.ValidationError("The stage and subject must belong to the same institution.")
        if not _is_platform_admin(self) and stage_school_id != getattr(_request_user_school(self), "id", None):
            raise serializers.ValidationError("The stage and subject must belong to your institution.")
        return attrs


class ClassroomSerializer(serializers.ModelSerializer):
    school_name = serializers.CharField(source="school.name", read_only=True)
    academic_year_name = serializers.CharField(source="academic_year.name", read_only=True)
    term_number = serializers.IntegerField(source="term.term_number", read_only=True)
    stage_name = serializers.CharField(source="cambridge_stage.name", read_only=True, allow_null=True)
    montessori_level_name = serializers.CharField(source="montessori_level.name", read_only=True, allow_null=True)
    student_count = serializers.IntegerField(read_only=True)
    subject_count = serializers.IntegerField(read_only=True)
    primary_teacher = serializers.PrimaryKeyRelatedField(
        queryset=Teacher.objects.select_related("user").all(),
        required=False,
        allow_null=True,
        write_only=True,
    )
    primary_teacher_id = serializers.SerializerMethodField()
    primary_teacher_name = serializers.SerializerMethodField()

    class Meta:
        model = Classroom
        fields = [
            "id", "school", "school_name", "academic_year", "academic_year_name", "term", "term_number", "cambridge_stage", "stage_name",
            "montessori_level", "montessori_level_name", "name", "code", "capacity", "is_active", "student_count",
            "subject_count", "primary_teacher", "primary_teacher_id", "primary_teacher_name",
            "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "school_name", "academic_year_name", "term_number", "stage_name", "montessori_level_name", "student_count", "subject_count", "primary_teacher_id",
            "primary_teacher_name", "created_at", "updated_at",
        ]

    def _primary_assignment(self, classroom):
        assignments = getattr(classroom, "_prefetched_objects_cache", {}).get("teacher_assignments")
        if assignments is not None:
            return next(
                (
                    assignment for assignment in assignments
                    if assignment.role == ClassroomTeacherAssignment.Role.PRIMARY and assignment.is_active
                ),
                None,
            )
        return classroom.teacher_assignments.filter(
            role=ClassroomTeacherAssignment.Role.PRIMARY,
            is_active=True,
        ).select_related("teacher__user").first()

    def get_primary_teacher_id(self, classroom):
        assignment = self._primary_assignment(classroom)
        return str(assignment.teacher_id) if assignment else None

    def get_primary_teacher_name(self, classroom):
        assignment = self._primary_assignment(classroom)
        return assignment.teacher.user.full_name if assignment else None

    def validate(self, attrs):
        school = attrs.get("school", getattr(self.instance, "school", None))
        academic_year = attrs.get("academic_year", getattr(self.instance, "academic_year", None))
        term = attrs.get("term", getattr(self.instance, "term", None))
        primary_teacher = attrs.get("primary_teacher")
        user_school = _request_user_school(self)
        if school is None and not _is_platform_admin(self):
            school = user_school
        if not _is_platform_admin(self) and user_school is not None and school is not None and school.id != user_school.id:
            raise serializers.ValidationError({"school": "Classrooms must belong to your institution."})
        if academic_year is not None and school is not None and academic_year.school_id != school.id:
            raise serializers.ValidationError({"academic_year": "Academic year must belong to the selected institution."})
        if term is not None and academic_year is not None and term.academic_year_id != academic_year.id:
            raise serializers.ValidationError({"term": "Term must belong to the selected academic year."})
        if attrs.get("capacity", getattr(self.instance, "capacity", 30)) <= 0:
            raise serializers.ValidationError({"capacity": "Capacity must be greater than zero."})
        cambridge_stage = attrs.get("cambridge_stage", getattr(self.instance, "cambridge_stage", None))
        montessori_level = attrs.get("montessori_level", getattr(self.instance, "montessori_level", None))
        if (cambridge_stage is None) == (montessori_level is None):
            raise serializers.ValidationError({"non_field_errors": "Select exactly one of a Cambridge stage or a Montessori level."})
        if cambridge_stage is not None and school is not None:
            if cambridge_stage.programme.curriculum.school_id != school.id:
                raise serializers.ValidationError({"cambridge_stage": "The Cambridge stage must belong to the selected institution."})
        if montessori_level is not None and school is not None and montessori_level.school_id != school.id:
            raise serializers.ValidationError({"montessori_level": "The Montessori level must belong to the selected institution."})
        if primary_teacher is not None:
            if school is None or primary_teacher.school_id != school.id:
                raise serializers.ValidationError({
                    "primary_teacher": "The class teacher must belong to the same institution as the classroom."
                })
            if primary_teacher.status != "ACTIVE" or not primary_teacher.user.is_active:
                raise serializers.ValidationError({
                    "primary_teacher": "Only active teacher accounts can be assigned to a classroom."
                })
        return attrs

    @staticmethod
    def _sync_primary_teacher(classroom, teacher):
        assignments = ClassroomTeacherAssignment.objects.filter(
            classroom=classroom,
            role=ClassroomTeacherAssignment.Role.PRIMARY,
        )
        if teacher is None:
            assignments.filter(is_active=True).update(is_active=False)
            getattr(classroom, "_prefetched_objects_cache", {}).pop("teacher_assignments", None)
            return

        # Deactivate the previous class teacher before activating the selected one.
        # The unique constraint includes inactive rows, so reuse an existing row
        # when the same teacher is assigned again instead of creating a duplicate.
        assignments.exclude(teacher=teacher).filter(is_active=True).update(is_active=False)
        assignment, _ = assignments.get_or_create(
            teacher=teacher,
            defaults={
                "classroom": classroom,
                "teacher": teacher,
                "role": ClassroomTeacherAssignment.Role.PRIMARY,
                "is_active": True,
            },
        )
        if not assignment.is_active:
            assignment.is_active = True
            assignment.save(update_fields=["is_active", "updated_at"])
        # The viewset prefetches assignments; invalidate that cache so the
        # response serializer reflects the just-saved relationship.
        getattr(classroom, "_prefetched_objects_cache", {}).pop("teacher_assignments", None)

    @transaction.atomic
    def create(self, validated_data):
        primary_teacher = validated_data.pop("primary_teacher", None)
        classroom = super().create(validated_data)
        self._sync_primary_teacher(classroom, primary_teacher)
        return classroom

    @transaction.atomic
    def update(self, instance, validated_data):
        primary_teacher = validated_data.pop("primary_teacher", serializers.empty)
        classroom = super().update(instance, validated_data)
        if primary_teacher is not serializers.empty:
            self._sync_primary_teacher(classroom, primary_teacher)
        return classroom
