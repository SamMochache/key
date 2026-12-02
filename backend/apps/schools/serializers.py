from django.conf import settings
from rest_framework import serializers

from .models import School


class SchoolSerializer(serializers.ModelSerializer):
    student_count = serializers.IntegerField(read_only=True)
    teacher_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = School
        fields = [
            "id",
            "name",
            "short_name",
            "email",
            "phone_number",
            "website",
            "logo",
            "address",
            "city",
            "country",
            "timezone",
            "is_active",
            "student_count",
            "teacher_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "student_count", "teacher_count", "created_at", "updated_at"]

    def validate_logo(self, value):
        if value is None:
            return value
        if not settings.DEBUG and not getattr(settings, "MEDIA_STORAGE_CONFIGURED", False):
            raise serializers.ValidationError("Image storage is not configured. Configure private object storage before uploading logos.")
        if value.size > 3 * 1024 * 1024:
            raise serializers.ValidationError("Logo must be 3 MB or smaller.")
        return value

    def validate_short_name(self, value):
        return value.strip()

    def validate_name(self, value):
        return value.strip()
