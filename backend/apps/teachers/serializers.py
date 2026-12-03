from django.db import transaction
from rest_framework import serializers

from apps.assessments.permissions import get_user_school, is_platform_admin
from apps.identity.models import User

from .models.department import Department
from .models.teacher import Teacher
from .models.teacher_subject import TeacherSubject


class DepartmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Department
        fields = ("id", "school", "name", "code", "description", "is_active", "created_at", "updated_at")
        read_only_fields = ("id", "created_at", "updated_at")

    def validate(self, attrs):
        request = self.context.get("request")
        school = attrs.get("school") or getattr(self.instance, "school", None)
        if request and not is_platform_admin(request.user):
            profile_school = get_user_school(request.user)
            if profile_school is None or profile_school.pk != getattr(school, "pk", None):
                raise serializers.ValidationError({"school": "You can only use your own institution."})
        return attrs


class TeacherSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(source="user.full_name", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)
    initials = serializers.CharField(source="user.initials", read_only=True)
    school_name = serializers.CharField(source="school.name", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    first_name = serializers.CharField(write_only=True, required=False)
    last_name = serializers.CharField(write_only=True, required=False)
    account_email = serializers.EmailField(write_only=True, required=False)
    phone_number = serializers.CharField(write_only=True, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, required=False, min_length=8)
    is_active = serializers.BooleanField(source="user.is_active", required=False)

    class Meta:
        model = Teacher
        fields = (
            "id", "user", "full_name", "email", "initials", "school", "school_name",
            "employee_number", "employment_type", "employment_date", "status",
            "department", "department_name", "first_name", "last_name", "account_email",
            "phone_number", "password", "is_active", "created_at", "updated_at",
        )
        read_only_fields = ("id", "user", "full_name", "email", "initials", "school_name", "department_name", "created_at", "updated_at")

    def validate(self, attrs):
        request = self.context.get("request")
        school = attrs.get("school") or getattr(self.instance, "school", None)
        department = attrs.get("department") or getattr(self.instance, "department", None)
        employee_number = attrs.get("employee_number")
        account_email = attrs.get("account_email")
        if school is not None and request is not None and not is_platform_admin(request.user):
            profile_school = get_user_school(request.user)
            if profile_school is None or profile_school.pk != school.pk:
                raise serializers.ValidationError({"school": "You can only use your own institution."})
        if department and school and department.school_id != school.pk:
            raise serializers.ValidationError({"department": "Department must belong to the selected institution."})
        if employee_number and school:
            qs = Teacher.objects.filter(school=school, employee_number=employee_number)
            if self.instance:
                qs = qs.exclude(pk=self.instance.pk)
            if qs.exists():
                raise serializers.ValidationError({"employee_number": "This employee number is already used by this institution."})
        if account_email:
            qs = User.objects.filter(email__iexact=account_email.strip())
            if self.instance:
                qs = qs.exclude(pk=self.instance.user_id)
            if qs.exists():
                raise serializers.ValidationError({"account_email": "This email address is already in use."})
        if not self.instance:
            missing = [f for f in ("first_name", "last_name", "account_email", "password") if not attrs.get(f)]
            if missing:
                raise serializers.ValidationError({f: "This field is required when creating a teacher." for f in missing})
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        first_name = validated_data.pop("first_name")
        last_name = validated_data.pop("last_name")
        account_email = validated_data.pop("account_email")
        phone_number = validated_data.pop("phone_number", "")
        password = validated_data.pop("password")
        user = User.objects.create_user(email=account_email, password=password, first_name=first_name, last_name=last_name, phone_number=phone_number)
        validated_data["user"] = user
        return Teacher.objects.create(**validated_data)

    @transaction.atomic
    def update(self, instance, validated_data):
        first_name = validated_data.pop("first_name", None)
        last_name = validated_data.pop("last_name", None)
        account_email = validated_data.pop("account_email", None)
        phone_number = validated_data.pop("phone_number", None)
        password = validated_data.pop("password", None)
        user_data = validated_data.pop("user", {})
        user = instance.user
        if first_name is not None: user.first_name = first_name
        if last_name is not None: user.last_name = last_name
        if account_email is not None: user.email = account_email.strip().lower()
        if phone_number is not None: user.phone_number = phone_number
        if password: user.set_password(password)
        if "is_active" in user_data: user.is_active = user_data["is_active"]
        user.save()
        return super().update(instance, validated_data)


class TeacherSubjectSerializer(serializers.ModelSerializer):
    teacher_name = serializers.CharField(source="teacher.user.full_name", read_only=True)
    subject_name = serializers.CharField(source="subject.name", read_only=True)
    classroom_name = serializers.CharField(source="classroom.name", read_only=True)
    academic_year_name = serializers.CharField(source="academic_year.name", read_only=True)
    term_number = serializers.IntegerField(source="term.term_number", read_only=True)

    class Meta:
        model = TeacherSubject
        fields = (
            "id", "teacher", "teacher_name", "subject", "subject_name", "classroom", "classroom_name",
            "academic_year", "academic_year_name", "term", "term_number", "role", "start_date", "end_date", "is_active",
        )
        read_only_fields = ("id", "teacher_name", "subject_name", "classroom_name", "academic_year_name", "term_number")

    def validate(self, attrs):
        from apps.assessments.permissions import get_user_school

        teacher = attrs.get("teacher", getattr(self.instance, "teacher", None))
        subject = attrs.get("subject", getattr(self.instance, "subject", None))
        classroom = attrs.get("classroom", getattr(self.instance, "classroom", None))
        academic_year = attrs.get("academic_year", getattr(self.instance, "academic_year", None))
        term = attrs.get("term", getattr(self.instance, "term", None))
        start_date = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end_date = attrs.get("end_date", getattr(self.instance, "end_date", None))
        request = self.context.get("request")

        if teacher and classroom and teacher.school_id != classroom.school_id:
            raise serializers.ValidationError({"teacher": "The teacher must belong to the classroom's institution."})
        if subject and classroom and subject.curriculum.school_id != classroom.school_id:
            raise serializers.ValidationError({"subject": "The subject must belong to the classroom's institution."})
        if teacher and teacher.status != "ACTIVE":
            raise serializers.ValidationError({"teacher": "Only active teachers can receive subject assignments."})
        if teacher and not teacher.user.is_active:
            raise serializers.ValidationError({"teacher": "The teacher's user account is inactive."})
        if classroom and not classroom.is_active:
            raise serializers.ValidationError({"classroom": "Choose an active classroom."})
        if subject and not subject.is_active:
            raise serializers.ValidationError({"subject": "Choose an active subject."})
        if classroom and academic_year and classroom.academic_year_id != academic_year.pk:
            raise serializers.ValidationError({"academic_year": "The academic year must match the selected classroom."})
        if classroom and academic_year and classroom.school_id != academic_year.school_id:
            raise serializers.ValidationError({"academic_year": "The academic year must belong to the classroom's institution."})
        if classroom and term and classroom.term_id != term.pk:
            raise serializers.ValidationError({"term": "The term must match the selected classroom."})
        if academic_year and term and term.academic_year_id != academic_year.pk:
            raise serializers.ValidationError({"term": "The selected term must belong to the academic year."})
        if start_date and end_date and end_date < start_date:
            raise serializers.ValidationError({"end_date": "The end date cannot be earlier than the start date."})
        if all((teacher, subject, classroom, academic_year, term)):
            duplicate = TeacherSubject.objects.filter(
                teacher=teacher, subject=subject, classroom=classroom,
                academic_year=academic_year, term=term,
            )
            if self.instance:
                duplicate = duplicate.exclude(pk=self.instance.pk)
            if duplicate.exists():
                raise serializers.ValidationError({"non_field_errors": "This teacher is already assigned to this subject and classroom for the selected academic term."})

        if request and classroom:
            school = get_user_school(request.user)
            if school is not None and classroom.school_id != school.pk:
                raise serializers.ValidationError({"classroom": "You can only assign teachers within your institution."})
        return attrs
