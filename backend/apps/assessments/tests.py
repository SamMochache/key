from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase
from rest_framework.test import APIRequestFactory

from rest_framework.exceptions import ValidationError

from apps.assessments.evidence_api_views import EvidenceAccessPermission, EvidenceViewSet
from apps.assessments.evidence_serializers import EvidenceSerializer
from apps.assessments.serializers import AssessmentSerializer, AssessmentSubmissionSerializer, CompetencyEvaluationSerializer, RubricCriterionSerializer, validate_assessment_document
from apps.assessments.competency_api_views import CompetencyViewSet
from apps.assessments.permissions import UserRole, teacher_can_access_classroom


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


class EvidenceRelationshipTenantTests(SimpleTestCase):
    @patch("apps.assessments.evidence_serializers.get_user_school", return_value=None)
    @patch("apps.assessments.evidence_serializers.get_user_role", return_value=UserRole.ADMIN)
    def test_platform_admin_cannot_link_evidence_to_cross_school_assessment(
        self, _get_role, _get_school
    ):
        submission = SimpleNamespace(
            enrollment=SimpleNamespace(
                student=SimpleNamespace(school_id="school-a")
            ),
            assessment=SimpleNamespace(
                teacher=SimpleNamespace(school_id="school-b")
            ),
        )
        serializer = EvidenceSerializer(
            context={"request": SimpleNamespace(user=object())}
        )

        with self.assertRaises(ValidationError):
            serializer.validate({"submission": submission, "description": "Evidence note"})


class StudentSubmissionClassroomScopeTests(SimpleTestCase):
    @patch("apps.assessments.serializers.get_user_school", return_value=SimpleNamespace(id="school-a"))
    @patch("apps.assessments.serializers.get_user_role", return_value=UserRole.STUDENT)
    def test_student_cannot_submit_assessment_for_another_classroom(
        self, _get_role, _get_school
    ):
        student = SimpleNamespace(id="student-a")
        user = SimpleNamespace(student_profile=student)
        enrollment = SimpleNamespace(
            student_id="student-a",
            student=SimpleNamespace(school_id="school-a"),
            classroom_id="class-b",
        )
        assessment = SimpleNamespace(
            status="PUBLISHED",
            teacher=SimpleNamespace(school_id="school-a"),
            lesson_session=SimpleNamespace(
                timetable_entry=SimpleNamespace(classroom_id="class-a")
            ),
        )
        serializer = AssessmentSubmissionSerializer(
            context={"request": SimpleNamespace(user=user)}
        )

        with self.assertRaises(ValidationError):
            serializer.validate({"assessment": assessment, "enrollment": enrollment})


class CompetencyEvaluationRelationshipTests(SimpleTestCase):
    @patch("apps.assessments.serializers.get_user_school", return_value=None)
    def test_platform_admin_cannot_attach_another_school_competency(self, _get_school):
        evaluation = SimpleNamespace(
            submission=SimpleNamespace(
                enrollment=SimpleNamespace(
                    student=SimpleNamespace(school_id="school-a")
                )
            )
        )
        competency = SimpleNamespace(school_id="school-b")
        serializer = CompetencyEvaluationSerializer(
            context={"request": SimpleNamespace(user=object())}
        )

        with self.assertRaises(ValidationError):
            serializer.validate({"evaluation": evaluation, "competency": competency})


class CompetencyTenantQuerysetTests(SimpleTestCase):
    @patch("apps.assessments.competency_api_views.get_user_school")
    @patch("apps.assessments.competency_api_views.is_platform_admin", return_value=False)
    @patch("apps.assessments.competency_api_views.get_user_role", return_value=UserRole.ADMIN)
    @patch("apps.assessments.competency_api_views.Competency.objects")
    def test_school_admin_competencies_are_school_scoped(
        self, manager, _get_role, _is_platform_admin, get_user_school
    ):
        school = SimpleNamespace(id="school-a")
        get_user_school.return_value = school
        queryset = MagicMock()
        manager.filter.return_value = queryset
        view = CompetencyViewSet()
        view.request = SimpleNamespace(user=object())

        view.get_queryset()

        manager.filter.assert_called_once_with(school=school, is_active=True)

    @patch("apps.assessments.competency_api_views.is_platform_admin", return_value=True)
    @patch("apps.assessments.competency_api_views.get_user_role", return_value=UserRole.ADMIN)
    @patch("apps.assessments.competency_api_views.Competency.objects")
    def test_platform_admin_can_view_competencies_across_schools(
        self, manager, _get_role, _is_platform_admin
    ):
        queryset = MagicMock()
        manager.all.return_value = queryset
        view = CompetencyViewSet()
        view.request = SimpleNamespace(user=object())

        result = view.get_queryset()

        self.assertIs(result, queryset)
        manager.all.assert_called_once()


class TeacherClassroomTenantScopeTests(SimpleTestCase):
    @patch("apps.assessments.permissions.ClassroomTeacherAssignment.objects")
    @patch("apps.assessments.permissions.get_user_role", return_value=UserRole.TEACHER)
    def test_teacher_classroom_access_requires_matching_school(
        self, _get_role, assignments
    ):
        teacher = SimpleNamespace(id="teacher-a", school_id="school-a")
        assignments.filter.return_value.exists.return_value = True

        self.assertTrue(teacher_can_access_classroom(object_with_teacher(teacher), "class-a"))
        assignments.filter.assert_called_once_with(
            teacher_id="teacher-a",
            classroom_id="class-a",
            classroom__school_id="school-a",
            is_active=True,
        )


def object_with_teacher(teacher):
    return SimpleNamespace(teacher_profile=teacher)


class RubricCriterionParentTests(SimpleTestCase):
    def test_rubric_is_a_writable_required_serializer_field(self):
        serializer = RubricCriterionSerializer()

        self.assertIn("rubric", serializer.fields)
        self.assertFalse(serializer.fields["rubric"].read_only)
        self.assertTrue(serializer.fields["rubric"].required)

    @patch("apps.assessments.serializers.get_user_school", return_value=SimpleNamespace(id="school-a"))
    @patch("apps.assessments.serializers.get_user_role", return_value=UserRole.ADMIN)
    def test_school_admin_cannot_add_criterion_to_another_school_rubric(
        self, _get_role, _get_school
    ):
        rubric = SimpleNamespace(
            assessment=SimpleNamespace(
                teacher=SimpleNamespace(school_id="school-b")
            )
        )
        serializer = RubricCriterionSerializer(
            context={"request": SimpleNamespace(user=object())}
        )

        with self.assertRaises(ValidationError):
            serializer.validate_rubric(rubric)

    @patch("apps.assessments.serializers.get_user_school", return_value=SimpleNamespace(id="school-a"))
    @patch("apps.assessments.serializers.get_user_role", return_value=UserRole.TEACHER)
    def test_teacher_can_add_criterion_to_own_school_rubric(
        self, _get_role, _get_school
    ):
        teacher = SimpleNamespace(id="teacher-a")
        user = SimpleNamespace(teacher_profile=teacher)
        rubric = SimpleNamespace(
            assessment=SimpleNamespace(
                teacher_id="teacher-a",
                teacher=SimpleNamespace(school_id="school-a"),
            )
        )
        serializer = RubricCriterionSerializer(
            context={"request": SimpleNamespace(user=user)}
        )

        self.assertIs(serializer.validate_rubric(rubric), rubric)


class AssessmentFileFieldTests(SimpleTestCase):
    def test_assignment_and_student_submission_files_are_exposed(self):
        assessment = AssessmentSerializer()
        submission = AssessmentSubmissionSerializer()

        self.assertIn("assignment_file", assessment.fields)
        self.assertIn("submission_file", submission.fields)
        self.assertFalse(assessment.fields["assignment_file"].read_only)
        self.assertFalse(submission.fields["submission_file"].read_only)


class AssessmentUploadValidationTests(SimpleTestCase):
    def test_valid_pdf_is_accepted(self):
        upload = SimpleUploadedFile("assignment.pdf", b"%PDF-1.7\ncontent")

        self.assertIs(validate_assessment_document(upload, "assignment_file"), upload)

    def test_pdf_extension_with_non_pdf_content_is_rejected(self):
        upload = SimpleUploadedFile("assignment.pdf", b"<html>not a PDF</html>")

        with self.assertRaises(ValidationError):
            validate_assessment_document(upload, "assignment_file")

    def test_executable_or_html_extension_is_rejected(self):
        upload = SimpleUploadedFile("payload.html", b"<script>alert(1)</script>")

        with self.assertRaises(ValidationError):
            validate_assessment_document(upload, "submission_file")

    def test_office_open_xml_requires_zip_signature(self):
        upload = SimpleUploadedFile("homework.docx", b"not a zip archive")

        with self.assertRaises(ValidationError):
            validate_assessment_document(upload, "submission_file")
