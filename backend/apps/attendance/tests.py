from types import SimpleNamespace
from unittest.mock import patch

from django.test import SimpleTestCase

from apps.attendance.views import admin_can_access_lesson
from apps.assessments.permissions import UserRole


class AttendanceTenantScopeTests(SimpleTestCase):
    @patch("apps.attendance.views.get_user_school")
    @patch("apps.attendance.views.is_platform_admin")
    @patch("apps.attendance.views.get_user_role", return_value=UserRole.ADMIN)
    def test_school_admin_can_manage_only_own_school_lesson(
        self, _get_role, is_platform_admin, get_user_school
    ):
        user = object()
        get_user_school.return_value = SimpleNamespace(id="school-a")
        is_platform_admin.return_value = False
        own_lesson = SimpleNamespace(
            timetable_entry=SimpleNamespace(classroom=SimpleNamespace(school_id="school-a"))
        )
        other_lesson = SimpleNamespace(
            timetable_entry=SimpleNamespace(classroom=SimpleNamespace(school_id="school-b"))
        )

        self.assertTrue(admin_can_access_lesson(user, own_lesson))
        self.assertFalse(admin_can_access_lesson(user, other_lesson))

    @patch("apps.attendance.views.is_platform_admin", return_value=True)
    @patch("apps.attendance.views.get_user_role", return_value=UserRole.ADMIN)
    def test_platform_admin_can_manage_any_school_lesson(self, _get_role, _is_platform_admin):
        lesson = SimpleNamespace(
            timetable_entry=SimpleNamespace(classroom=SimpleNamespace(school_id="school-b"))
        )
        self.assertTrue(admin_can_access_lesson(object(), lesson))

    @patch("apps.attendance.views.get_user_school", return_value=None)
    @patch("apps.attendance.views.is_platform_admin", return_value=False)
    @patch("apps.attendance.views.get_user_role", return_value=UserRole.ADMIN)
    def test_admin_without_valid_school_context_is_denied(
        self, _get_role, _is_platform_admin, _get_school
    ):
        lesson = SimpleNamespace(
            timetable_entry=SimpleNamespace(classroom=SimpleNamespace(school_id="school-a"))
        )
        self.assertFalse(admin_can_access_lesson(object(), lesson))
