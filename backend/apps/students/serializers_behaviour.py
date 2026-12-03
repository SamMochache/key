from rest_framework import serializers
from apps.assessments.permissions import get_user_school

from .models import BehaviourRecord, Student


class BehaviourRecordSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="student.user.full_name", read_only=True)
    admission_number = serializers.CharField(source="student.admission_number", read_only=True)
    recorded_by_name = serializers.CharField(source="recorded_by.full_name", read_only=True)

    class Meta:
        model = BehaviourRecord
        fields = (
            "id", "student", "student_name", "admission_number", "record_type", "category",
            "title", "description", "occurred_on", "severity", "action_taken",
            "follow_up_status", "follow_up_date", "recorded_by", "recorded_by_name",
            "created_at", "updated_at",
        )
        read_only_fields = ("id", "recorded_by", "recorded_by_name", "created_at", "updated_at")

    def validate_student(self, student):
        request = self.context["request"]
        if self.instance is not None and student.pk != self.instance.student_id:
            raise serializers.ValidationError('A behaviour record cannot be reassigned to another learner.')
        school = get_user_school(request.user)
        if school is None or student.school_id != school.id:
            raise serializers.ValidationError("Select a learner from your institution.")
        return student

    def validate(self, attrs):
        record_type = attrs.get("record_type", getattr(self.instance, "record_type", None))
        severity = attrs.get("severity", getattr(self.instance, "severity", "LOW"))
        follow_up_date = attrs.get("follow_up_date", getattr(self.instance, "follow_up_date", None))
        if record_type == BehaviourRecord.RecordType.POSITIVE and severity != BehaviourRecord.Severity.LOW:
            raise serializers.ValidationError({"severity": "Positive observations must use low severity."})
        if follow_up_date and follow_up_date < attrs.get("occurred_on", getattr(self.instance, "occurred_on", None)):
            raise serializers.ValidationError({"follow_up_date": "Follow-up date cannot be before the observation date."})
        return attrs
