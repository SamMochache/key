from datetime import date
from types import SimpleNamespace

from django.test import SimpleTestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.test import APITestCase

from apps.identity.models import User
from apps.schools.models import School, SchoolAdministrator
from apps.students.models import Student

from .models import Portfolio
from .serializers import PortfolioItemSerializer


class PortfolioTenantIsolationTests(APITestCase):
    def setUp(self):
        self.school_a = School.objects.create(name="School A", short_name="PORT-A")
        self.school_b = School.objects.create(name="School B", short_name="PORT-B")
        self.admin_user = User.objects.create_user(
            email="admin-a@example.com",
            password="StrongPassword123!",
            first_name="School",
            last_name="Admin",
        )
        SchoolAdministrator.objects.create(user=self.admin_user, school=self.school_a)

        self.student_user_a = User.objects.create_user(
            email="student-a@example.com",
            password="StrongPassword123!",
            first_name="Student",
            last_name="A",
        )
        self.student_a = Student.objects.create(
            user=self.student_user_a,
            school=self.school_a,
            admission_number="A-001",
            admission_date=date(2026, 1, 1),
            date_of_birth=date(2018, 1, 1),
            gender="male",
        )
        self.student_user_b = User.objects.create_user(
            email="student-b@example.com",
            password="StrongPassword123!",
            first_name="Student",
            last_name="B",
        )
        self.student_b = Student.objects.create(
            user=self.student_user_b,
            school=self.school_b,
            admission_number="B-001",
            admission_date=date(2026, 1, 1),
            date_of_birth=date(2018, 1, 1),
            gender="female",
        )
        self.portfolio_a = Portfolio.objects.create(student=self.student_a)
        self.portfolio_b = Portfolio.objects.create(student=self.student_b)

    def test_institution_admin_only_sees_own_portfolios(self):
        self.client.force_authenticate(self.admin_user)
        response = self.client.get(reverse("portfolio-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["id"], str(self.portfolio_a.id))

    def test_institution_admin_cannot_create_portfolio_for_other_school(self):
        self.client.force_authenticate(self.admin_user)
        response = self.client.post(
            reverse("portfolio-list"),
            {"student": str(self.student_b.id)},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class PortfolioItemRelationshipTenantTests(SimpleTestCase):
    def test_portfolio_item_rejects_cross_school_assessment(self):
        portfolio = SimpleNamespace(
            student_id="student-a",
            student=SimpleNamespace(school_id="school-a"),
        )
        submission = SimpleNamespace(
            enrollment=SimpleNamespace(student_id="student-a"),
            assessment=SimpleNamespace(teacher=SimpleNamespace(school_id="school-b")),
        )
        serializer = PortfolioItemSerializer()

        with self.assertRaises(ValidationError):
            serializer.validate({
                "portfolio": portfolio,
                "assessment_submission": submission,
            })
