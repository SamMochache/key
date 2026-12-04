from datetime import date
from types import SimpleNamespace

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.schools.models import School, SchoolAdministrator
from apps.platform_admin.models import AuditLog
from apps.teachers.models.department import Department
from apps.teachers.models.teacher import Teacher
from apps.lessons.views import is_admin as is_lesson_admin, is_platform_admin as is_lesson_platform_admin
from apps.communication.views import is_platform_admin as is_communication_platform_admin
from apps.academics.programme_views import ProgrammeAdminPermission

from .models import User


class IdentityApiTests(APITestCase):
    def setUp(self):
        self.password = "Strong-test-password-123!"
        self.user = User.objects.create_user(
            email="user@example.com",
            password=self.password,
            first_name="Regular",
            last_name="User",
        )
        self.staff = User.objects.create_superuser(
            email="admin@example.com",
            password=self.password,
            first_name="System",
            last_name="Admin",
        )
        self.school = School.objects.create(name="Role Test School", short_name="ROLE", city="Nairobi")
        self.teacher_user = User.objects.create_user(
            email="teacher@example.com",
            password=self.password,
            first_name="Staff",
            last_name="Teacher",
        )
        department = Department.objects.create(school=self.school, name="Primary", code="PRI")
        Teacher.objects.create(
            user=self.teacher_user,
            school=self.school,
            employee_number="T-ROLE-001",
            employment_type="FULL_TIME",
            employment_date=date(2025, 1, 1),
            department=department,
        )
        self.teacher_user.is_staff = True
        self.teacher_user.save(update_fields=["is_staff"])
        self.inactive_admin = User.objects.create_user(
            email="inactive-admin@example.com",
            password=self.password,
            first_name="Inactive",
            last_name="Administrator",
        )
        SchoolAdministrator.objects.create(
            user=self.inactive_admin,
            school=self.school,
            is_active=False,
        )
        self.inactive_admin.refresh_from_db()

    def test_current_user_requires_authentication(self):
        response = self.client.get(reverse("current-user"))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_current_user_returns_authenticated_user(self):
        self.client.force_authenticate(user=self.user)

        response = self.client.get(reverse("current-user"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["id"], str(self.user.id))
        self.assertEqual(response.data["email"], self.user.email)
        self.assertEqual(response.data["role"], "user")

    def test_staff_user_is_reported_as_admin(self):
        self.client.force_authenticate(user=self.staff)

        response = self.client.get(reverse("current-user"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["role"], "admin")
    
    def test_staff_flag_does_not_override_teacher_role(self):
        self.client.force_authenticate(self.teacher_user)

        response = self.client.get(reverse("current-user"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["role"], "teacher")
        self.assertEqual(response.data["school_id"], str(self.school.id))
        self.assertNotIn("platform_admin", response.data)

    def test_staff_flagged_teacher_can_only_list_own_school(self):
        other_school = School.objects.create(
            name="Other Tenant School",
            short_name="OTHER",
            city="Mombasa",
        )
        self.client.force_authenticate(self.teacher_user)

        response = self.client.get(reverse("school-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        returned_ids = {item["id"] for item in response.data}
        self.assertEqual(returned_ids, {str(self.school.id)})
        self.assertNotIn(str(other_school.id), returned_ids)

    def test_staff_flagged_teacher_school_me_returns_own_school(self):
        self.client.force_authenticate(self.teacher_user)

        response = self.client.get(reverse("school-me"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["id"], str(self.school.id))

    def test_staff_flagged_teacher_is_not_platform_admin_in_lessons_or_communications(self):
        self.assertFalse(is_lesson_platform_admin(self.teacher_user))
        self.assertFalse(is_communication_platform_admin(self.teacher_user))
        self.assertFalse(is_lesson_admin(self.teacher_user))

    def test_staff_flagged_teacher_cannot_manage_programmes(self):
        request = SimpleNamespace(user=self.teacher_user, method="POST")
        self.assertFalse(ProgrammeAdminPermission().has_permission(request, None))

    def test_inactive_school_admin_is_not_a_platform_admin(self):
        self.client.force_authenticate(self.inactive_admin)

        response = self.client.get(reverse("current-user"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["role"], "user")
        self.assertNotIn("school_id", response.data)
        self.assertNotIn("platform_admin", response.data)

    def test_staff_teacher_cannot_access_platform_control_plane(self):
        self.client.force_authenticate(self.teacher_user)

        response = self.client.get(reverse("platform-summary"))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_inactive_school_admin_cannot_list_students_or_schools(self):
        self.client.force_authenticate(self.inactive_admin)

        students = self.client.get(reverse("student-list"))
        schools = self.client.get(reverse("school-list"))
        platform_summary = self.client.get(reverse("platform-summary"))

        self.assertEqual(students.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(schools.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(platform_summary.status_code, status.HTTP_403_FORBIDDEN)

    def test_staff_without_institution_profile_remains_platform_admin(self):
        platform_staff = User.objects.create_user(
            email="platform-staff@example.com",
            password=self.password,
            first_name="Platform",
            last_name="Staff",
            is_staff=True,
        )
        self.client.force_authenticate(platform_staff)

        response = self.client.get(reverse("current-user"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["role"], "admin")
        self.assertTrue(response.data["platform_admin"])

    def test_token_endpoint_accepts_email_and_password(self):
        response = self.client.post(
            reverse("token-obtain-pair"),
            {"email": self.user.email, "password": self.password},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)

    def test_token_endpoint_rejects_invalid_password(self):
        response = self.client.post(
            reverse("token-obtain-pair"),
            {"email": self.user.email, "password": "wrong-password"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


    def test_successful_login_is_audited_without_recording_credentials_or_tokens(self):
        response = self.client.post(
            reverse("token-obtain-pair"),
            {"email": self.user.email, "password": self.password},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        event = AuditLog.objects.get(action="AUTH_LOGIN_SUCCESS")
        self.assertEqual(event.actor_id, self.user.id)
        self.assertEqual(event.metadata, {"outcome": "success"})
        self.assertIsNotNone(event.ip_address)
        self.assertNotIn("access", event.metadata)
        self.assertNotIn("refresh", event.metadata)

    def test_failed_login_is_audited_without_storing_submitted_email(self):
        response = self.client.post(
            reverse("token-obtain-pair"),
            {"email": self.user.email, "password": "wrong-password"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        event = AuditLog.objects.get(action="AUTH_LOGIN_FAILED")
        self.assertIsNone(event.actor_id)
        self.assertEqual(event.metadata, {
            "outcome": "failure",
            "reason_code": "invalid_credentials",
        })
        self.assertNotIn(self.user.email, str(event.metadata))

    def test_password_change_is_audited(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(
            reverse("change-password"),
            {
                "current_password": self.password,
                "new_password": "Strong-new-password-456!",
                "confirm_password": "Strong-new-password-456!",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        event = AuditLog.objects.get(action="PASSWORD_CHANGED")
        self.assertEqual(event.actor_id, self.user.id)
        self.assertEqual(event.metadata, {"outcome": "success"})


    def test_refresh_rotation_returns_a_new_token_and_blacklists_the_old_one(self):
        pair = self.client.post(
            reverse("token-obtain-pair"),
            {"email": self.user.email, "password": self.password},
            format="json",
        )
        old_refresh = pair.data["refresh"]

        rotated = self.client.post(
            reverse("token-refresh"),
            {"refresh": old_refresh},
            format="json",
        )

        self.assertEqual(rotated.status_code, status.HTTP_200_OK)
        self.assertIn("access", rotated.data)
        self.assertIn("refresh", rotated.data)
        self.assertNotEqual(rotated.data["refresh"], old_refresh)

        reused = self.client.post(
            reverse("token-refresh"),
            {"refresh": old_refresh},
            format="json",
        )
        self.assertEqual(reused.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_logout_blacklists_the_presented_refresh_token(self):
        pair = self.client.post(
            reverse("token-obtain-pair"),
            {"email": self.user.email, "password": self.password},
            format="json",
        )

        logout = self.client.post(
            reverse("logout"),
            {"refresh": pair.data["refresh"]},
            format="json",
        )
        refresh_after_logout = self.client.post(
            reverse("token-refresh"),
            {"refresh": pair.data["refresh"]},
            format="json",
        )

        self.assertEqual(logout.status_code, status.HTTP_205_RESET_CONTENT)
        self.assertEqual(refresh_after_logout.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_authenticated_user_cannot_revoke_another_users_refresh_token(self):
        other_user = User.objects.create_user(
            email="other-user@example.com",
            password=self.password,
            first_name="Other",
            last_name="User",
        )
        other_pair = self.client.post(
            reverse("token-obtain-pair"),
            {"email": other_user.email, "password": self.password},
            format="json",
        )
        own_pair = self.client.post(
            reverse("token-obtain-pair"),
            {"email": self.user.email, "password": self.password},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {own_pair.data['access']}")

        response = self.client.post(
            reverse("logout"),
            {"refresh": other_pair.data["refresh"]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        still_valid = self.client.post(
            reverse("token-refresh"),
            {"refresh": other_pair.data["refresh"]},
            format="json",
        )
        self.assertEqual(still_valid.status_code, status.HTTP_200_OK)


    def test_password_change_revokes_all_existing_refresh_tokens(self):
        pair = self.client.post(
            reverse("token-obtain-pair"),
            {"email": self.user.email, "password": self.password},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {pair.data['access']}")
        changed = self.client.post(
            reverse("change-password"),
            {
                "current_password": self.password,
                "new_password": "Strong-new-password-789!",
                "confirm_password": "Strong-new-password-789!",
            },
            format="json",
        )
        refreshed = self.client.post(
            reverse("token-refresh"),
            {"refresh": pair.data["refresh"]},
            format="json",
        )

        self.assertEqual(changed.status_code, status.HTTP_200_OK)
        self.assertEqual(refreshed.status_code, status.HTTP_401_UNAUTHORIZED)
