from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.test import SimpleTestCase
from rest_framework.test import APIRequestFactory

from apps.assessments.evidence_api_views import EvidenceAccessPermission, EvidenceViewSet
from apps.assessments.permissions import UserRole


class EvidenceAccessPermissionTests(SimpleTestCase):
    @patch("apps.assessments.evidence_api_views.get_user_role")
    def test_parent_cannot_read_assessment_evidence(self, get_role):
        get_role.return_value = UserRole.PARENT
        request = SimpleNamespace(user=object(), method="GET")
        self.assertFalse(EvidenceAccessPermission().has_permission(request, None))

    @patch("apps.assessments.evidence_api_views.get_user_role")
    def test_student_cannot_write_assessment_evidence(self, get_role):
        get_role.return_value = UserRole.STUDENT
        request = SimpleNamespace(user=object(), method="POST")
        self.assertFalse(EvidenceAccessPermission().has_permission(request, None))

    @patch("apps.assessments.evidence_api_views.get_user_role")
    def test_student_can_read_assessment_evidence(self, get_role):
        get_role.return_value = UserRole.STUDENT
        request = SimpleNamespace(user=object(), method="GET")
        self.assertTrue(EvidenceAccessPermission().has_permission(request, None))


class EvidenceTenantQuerysetTests(SimpleTestCase):
    @patch("apps.assessments.evidence_api_views.get_user_school")
    @patch("apps.assessments.evidence_api_views.is_platform_admin", return_value=False)
    @patch("apps.assessments.evidence_api_views.get_user_role", return_value=UserRole.ADMIN)
    @patch("apps.assessments.evidence_api_views.Evidence.objects")
    def test_school_admin_queryset_is_limited_to_own_school(
        self, manager, _get_role, _is_platform_admin, get_user_school
    ):
        school = SimpleNamespace(id="school-a")
        get_user_school.return_value = school
        queryset = MagicMock()
        manager.select_related.return_value = queryset
        view = EvidenceViewSet()
        view.request = SimpleNamespace(user=object())

        view.get_queryset()

        queryset.filter.assert_called_once_with(submission__enrollment__student__school=school)

    @patch("apps.assessments.evidence_api_views.is_platform_admin", return_value=True)
    @patch("apps.assessments.evidence_api_views.get_user_role", return_value=UserRole.ADMIN)
    @patch("apps.assessments.evidence_api_views.Evidence.objects")
    def test_platform_admin_queryset_is_not_tenant_restricted(
        self, manager, _get_role, _is_platform_admin
    ):
        queryset = MagicMock()
        manager.select_related.return_value = queryset
        view = EvidenceViewSet()
        view.request = SimpleNamespace(user=object())

        result = view.get_queryset()

        self.assertIs(result, queryset)
        queryset.filter.assert_not_called()
