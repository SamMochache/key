from datetime import date

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.identity.models import User
from apps.schools.models import School
from apps.teachers.models.department import Department
from apps.teachers.models.teacher import Teacher
from .models import Student


class BehaviourRecordAccessTests(APITestCase):
    def setUp(self):
        self.school = School.objects.create(name="KEY Test School", short_name="KEYT", city="Nairobi")
        self.other_school = School.objects.create(name="Other School", short_name="OTHER", city="Nairobi")
        self.platform_admin = User.objects.create_superuser(email="platform@example.com", password="StrongPassword123!")
        self.teacher_user = User.objects.create_user(
            email="teacher-behaviour@example.com", password="StrongPassword123!",
            first_name="Test", last_name="Teacher",
        )
        self.student_user = User.objects.create_user(
            email="student-behaviour@example.com", password="StrongPassword123!",
            first_name="Test", last_name="Student",
        )
        department = Department.objects.create(school=self.school, name="Primary", code="PRI")
        Teacher.objects.create(
            user=self.teacher_user, school=self.school, employee_number="T-BEH-001",
            employment_type="FULL_TIME", employment_date=date(2025, 1, 1), department=department,
        )
        self.student = Student.objects.create(
            user=self.student_user, school=self.school, admission_number="KEY-BEH-001",
            admission_date=date(2026, 1, 1), date_of_birth=date(2015, 1, 1), gender="male",
        )
        self.url = reverse("behaviour-record-list")

    def test_student_cannot_read_behaviour_records(self):
        self.client.force_authenticate(self.student_user)
        response = self.client.get(self.url, {"student": str(self.student.id)})
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_platform_admin_without_school_context_cannot_read_behaviour_records(self):
        self.client.force_authenticate(self.platform_admin)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 0)

    def test_teacher_cannot_record_for_student_without_class_assignment(self):
        self.client.force_authenticate(self.teacher_user)
        response = self.client.post(self.url, {
            "student": str(self.student.id),
            "record_type": "CONCERN",
            "category": "OTHER",
            "title": "Test observation",
            "description": "A factual test observation.",
            "occurred_on": "2026-12-03",
            "severity": "LOW",
            "follow_up_status": "NOT_REQUIRED",
        }, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_cannot_create_record_for_another_institution(self):
        other_user = User.objects.create_user(
            email="other-student-behaviour@example.com", password="StrongPassword123!",
            first_name="Other", last_name="Student",
        )
        other_student = Student.objects.create(
            user=other_user, school=self.other_school, admission_number="OTHER-BEH-001",
            admission_date=date(2026, 1, 1), date_of_birth=date(2015, 2, 1), gender="female",
        )
        self.client.force_authenticate(self.teacher_user)
        response = self.client.post(self.url, {
            "student": str(other_student.id),
            "record_type": "CONCERN",
            "category": "OTHER",
            "title": "Cross-school attempt",
            "description": "This must be rejected.",
            "occurred_on": "2026-12-03",
            "severity": "LOW",
            "follow_up_status": "NOT_REQUIRED",
        }, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
