from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase
from rest_framework.test import APIRequestFactory

from rest_framework.exceptions import ValidationError

from apps.assessments.evidence_api_views import EvidenceAccessPermission, EvidenceViewSet
from apps.assessments.api_views import AssessmentSubmissionViewSet
from apps.assessments.evidence_serializers import EvidenceSerializer
from apps.assessments.serializers import AssessmentQuestionScoreSerializer, AssessmentQuestionSerializer, AssessmentQuestionStudentSerializer, AssessmentSerializer, AssessmentSubmissionSerializer, CompetencyEvaluationSerializer, CriterionScoreSerializer, RubricCriterionSerializer
from apps.assessments.competency_api_views import CompetencyViewSet
from apps.assessments.permissions import EvaluationAccessPermission, TeacherOrAdmin, UserRole, teacher_can_access_classroom
from core.constants.assessment import SubmissionStatus
from decimal import Decimal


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


class MultipleChoiceQuestionSerializerTests(SimpleTestCase):
    def test_answer_key_is_available_to_teachers_but_not_students(self):
        teacher_serializer = AssessmentQuestionSerializer()
        student_serializer = AssessmentQuestionStudentSerializer()

        self.assertIn("correct_option_index", teacher_serializer.fields)
        self.assertFalse(teacher_serializer.fields["correct_option_index"].write_only)
        self.assertNotIn("correct_option_index", student_serializer.fields)

    def test_question_requires_at_least_two_options(self):
        assessment = SimpleNamespace(
            id="assessment-a",
            assessment_type="QUIZ",
            status="DRAFT",
            teacher=SimpleNamespace(school_id="school-a"),
            teacher_id="teacher-a",
        )
        serializer = AssessmentQuestionSerializer(
            context={"request": SimpleNamespace(user=object())}
        )

        with self.assertRaises(ValidationError):
            serializer.validate({
                "assessment": assessment,
                "prompt": "What is 2 + 2?",
                "options": ["4"],
                "correct_option_index": 0,
                "points": Decimal("1"),
                "sequence": 1,
            })


class MultipleChoiceAutoGradeTests(SimpleTestCase):
    @patch("apps.assessments.api_views.AssessmentEvaluation.objects")
    @patch("apps.assessments.api_views.AssessmentQuestion.objects")
    def test_quiz_submission_is_scored_and_published_automatically(
        self, questions_manager, evaluations_manager
    ):
        questions_manager.filter.return_value.order_by.return_value = [
            SimpleNamespace(id="question-1", points=Decimal("2"), correct_option_index=1),
            SimpleNamespace(id="question-2", points=Decimal("3"), correct_option_index=0),
        ]
        submission = SimpleNamespace(
            assessment=SimpleNamespace(id="assessment-1"),
            answers={"question-1": 1, "question-2": 1},
            auto_score=None,
            auto_graded=False,
            status=SubmissionStatus.SUBMITTED,
            save=MagicMock(),
        )

        AssessmentSubmissionViewSet._auto_grade_quiz(submission)

        self.assertEqual(submission.auto_score, Decimal("2"))
        self.assertTrue(submission.auto_graded)
        self.assertEqual(submission.status, SubmissionStatus.GRADED)
        evaluations_manager.create.assert_called_once()
        evaluation_kwargs = evaluations_manager.create.call_args.kwargs
        self.assertEqual(evaluation_kwargs["total_score"], Decimal("2"))
        self.assertEqual(evaluation_kwargs["percentage"], Decimal("40.00"))
        self.assertTrue(evaluation_kwargs["published"])


    def test_published_quiz_questions_are_locked(self):
        assessment = SimpleNamespace(
            id="assessment-a",
            assessment_type="QUIZ",
            status="PUBLISHED",
            teacher=SimpleNamespace(school_id="school-a"),
            teacher_id="teacher-a",
        )
        serializer = AssessmentQuestionSerializer(
            context={"request": SimpleNamespace(user=object())}
        )

        with self.assertRaises(ValidationError):
            serializer.validate({
                "assessment": assessment,
                "prompt": "What is 2 + 2?",
                "options": ["3", "4", "5", "6"],
                "correct_option_index": 1,
                "points": Decimal("1"),
                "sequence": 1,
            })



class CriterionScoreRubricRelationshipTests(SimpleTestCase):
    def setUp(self):
        self.assessment = SimpleNamespace(
            id="assessment-a",
            rubric=SimpleNamespace(id="rubric-a"),
        )
        self.evaluation = SimpleNamespace(
            submission=SimpleNamespace(assessment=self.assessment)
        )
        self.criterion = SimpleNamespace(
            rubric_id="rubric-a",
            maximum_score=Decimal("10"),
        )
        self.serializer = CriterionScoreSerializer(
            context={"request": SimpleNamespace(user=object())}
        )

    @patch("apps.assessments.serializers.get_user_school", return_value=None)
    def test_accepts_criterion_from_assessments_rubric(self, _get_school):
        attrs = {
            "evaluation": self.evaluation,
            "criterion": self.criterion,
            "score": Decimal("8"),
        }

        self.assertEqual(self.serializer.validate(attrs), attrs)

    @patch("apps.assessments.serializers.get_user_school", return_value=None)
    def test_rejects_criterion_from_a_different_assessments_rubric(self, _get_school):
        foreign_criterion = SimpleNamespace(
            rubric_id="rubric-b",
            maximum_score=Decimal("10"),
        )

        with self.assertRaises(ValidationError) as raised:
            self.serializer.validate({
                "evaluation": self.evaluation,
                "criterion": foreign_criterion,
                "score": Decimal("8"),
            })

        self.assertIn("criterion", raised.exception.detail)

    @patch("apps.assessments.serializers.get_user_school", return_value=None)
    def test_rejects_criterion_when_assessment_has_no_rubric(self, _get_school):
        assessment_without_rubric = SimpleNamespace(id="assessment-a")
        evaluation = SimpleNamespace(
            submission=SimpleNamespace(assessment=assessment_without_rubric)
        )

        with self.assertRaises(ValidationError) as raised:
            self.serializer.validate({
                "evaluation": evaluation,
                "criterion": self.criterion,
                "score": Decimal("8"),
            })

        self.assertIn("criterion", raised.exception.detail)

    @patch("apps.assessments.serializers.get_user_school", return_value=None)
    def test_still_rejects_score_above_criterion_maximum(self, _get_school):
        with self.assertRaises(ValidationError) as raised:
            self.serializer.validate({
                "evaluation": self.evaluation,
                "criterion": self.criterion,
                "score": Decimal("11"),
            })

        self.assertIn("score", raised.exception.detail)


class EvaluationAccessPermissionTests(SimpleTestCase):
    @patch("apps.assessments.permissions.get_user_role", return_value=UserRole.STUDENT)
    def test_student_can_only_read_evaluations(self, _get_role):
        permission = EvaluationAccessPermission()
        self.assertTrue(permission.has_permission(SimpleNamespace(user=object(), method="GET"), None))
        self.assertFalse(permission.has_permission(SimpleNamespace(user=object(), method="POST"), None))
        self.assertFalse(permission.has_permission(SimpleNamespace(user=object(), method="PATCH"), None))

    @patch("apps.assessments.permissions.get_user_role", return_value=UserRole.TEACHER)
    def test_teacher_can_manage_evaluations(self, _get_role):
        self.assertTrue(EvaluationAccessPermission().has_permission(
            SimpleNamespace(user=object(), method="POST"), None
        ))

    @patch("apps.assessments.permissions.get_user_role", return_value=UserRole.STUDENT)
    def test_student_cannot_access_staff_only_rubric_management(self, _get_role):
        self.assertFalse(TeacherOrAdmin().has_permission(
            SimpleNamespace(user=object(), method="GET"), None
        ))


class ExaminationPaperSerializerTests(SimpleTestCase):
    def setUp(self):
        self.school = SimpleNamespace(id="school-a")
        self.assessment = SimpleNamespace(
            id="assessment-a",
            assessment_type="EXAM",
            status="DRAFT",
            teacher=SimpleNamespace(id="teacher-a", school_id="school-a"),
        )
        self.request = SimpleNamespace(user=object())
        self.serializer = AssessmentQuestionSerializer(
            context={"request": self.request}
        )

    @patch("apps.assessments.serializers.get_user_school")
    @patch("apps.assessments.serializers.get_user_role", return_value=UserRole.ADMIN)
    def test_written_question_accepts_no_options_or_answer_key(
        self, _get_role, get_school
    ):
        get_school.return_value = self.school
        validated = self.serializer.validate({
            "assessment": self.assessment,
            "question_type": "LONG_ANSWER",
            "options": [],
            "correct_option_index": None,
            "points": Decimal("15"),
            "section": None,
        })
        self.assertEqual(validated["question_type"], "LONG_ANSWER")
        self.assertEqual(validated["points"], Decimal("15"))

    @patch("apps.assessments.serializers.get_user_school")
    @patch("apps.assessments.serializers.get_user_role", return_value=UserRole.ADMIN)
    def test_multiple_choice_question_requires_valid_answer_key(
        self, _get_role, get_school
    ):
        get_school.return_value = self.school
        with self.assertRaises(ValidationError):
            self.serializer.validate({
                "assessment": self.assessment,
                "question_type": "MULTIPLE_CHOICE",
                "options": ["A", "B"],
                "correct_option_index": 2,
                "points": Decimal("5"),
                "section": None,
            })

    @patch("apps.assessments.serializers.get_user_school")
    @patch("apps.assessments.serializers.get_user_role", return_value=UserRole.ADMIN)
    def test_question_cannot_reference_section_from_another_assessment(
        self, _get_role, get_school
    ):
        get_school.return_value = self.school
        section = SimpleNamespace(assessment_id="assessment-b")
        with self.assertRaises(ValidationError):
            self.serializer.validate({
                "assessment": self.assessment,
                "question_type": "SHORT_ANSWER",
                "options": [],
                "correct_option_index": None,
                "points": Decimal("5"),
                "section": section,
            })

    @patch("apps.assessments.serializers.get_user_school")
    @patch("apps.assessments.serializers.get_user_role", return_value=UserRole.TEACHER)
    def test_teacher_cannot_add_question_to_another_teachers_assessment(
        self, _get_role, get_school
    ):
        get_school.return_value = self.school
        self.request.user = SimpleNamespace(
            teacher_profile=SimpleNamespace(id="teacher-b")
        )
        serializer = AssessmentQuestionSerializer(
            context={"request": self.request}
        )
        with self.assertRaises(ValidationError):
            serializer.validate({
                "assessment": self.assessment,
                "question_type": "SHORT_ANSWER",
                "options": [],
                "correct_option_index": None,
                "points": Decimal("5"),
                "section": None,
            })


class ExaminationAttemptAndMarkingValidationTests(SimpleTestCase):
    def setUp(self):
        self.school = SimpleNamespace(id="school-a")
        self.assessment = SimpleNamespace(
            id="exam-a",
            assessment_type="EXAM",
            status="PUBLISHED",
            teacher=SimpleNamespace(id="teacher-a", school_id="school-a"),
            lesson_session=SimpleNamespace(timetable_entry=SimpleNamespace(classroom_id="class-a")),
        )
        self.student = SimpleNamespace(id="student-a")
        self.enrollment = SimpleNamespace(
            id="enrollment-a",
            student_id="student-a",
            student=SimpleNamespace(id="student-a", school_id="school-a"),
            classroom_id="class-a",
        )
        self.user = SimpleNamespace(student_profile=self.student)
        self.question = SimpleNamespace(
            id="question-a",
            assessment_id="exam-a",
            question_type="SHORT_ANSWER",
            options=[],
            sequence=1,
            points=Decimal("5"),
        )

    @patch("apps.assessments.serializers.get_user_school", return_value=SimpleNamespace(id="school-a"))
    @patch("apps.assessments.serializers.get_user_role", return_value=UserRole.STUDENT)
    def test_student_exam_answer_validation_accepts_written_response(self, _role, _school):
        assessment = self.assessment
        assessment.questions = SimpleNamespace(all=lambda: [self.question])
        serializer = AssessmentSubmissionSerializer(
            context={"request": SimpleNamespace(user=self.user)}
        )
        validated = serializer.validate({
            "assessment": assessment,
            "enrollment": self.enrollment,
            "answers": {"question-a": "A complete written answer"},
        })
        self.assertEqual(validated["answers"]["question-a"], "A complete written answer")

    @patch("apps.assessments.serializers.get_user_school", return_value=SimpleNamespace(id="school-a"))
    @patch("apps.assessments.serializers.get_user_role", return_value=UserRole.STUDENT)
    def test_student_exam_must_answer_every_question(self, _role, _school):
        assessment = self.assessment
        assessment.questions = SimpleNamespace(all=lambda: [self.question])
        serializer = AssessmentSubmissionSerializer(
            context={"request": SimpleNamespace(user=self.user)}
        )
        with self.assertRaises(ValidationError):
            serializer.validate({
                "assessment": assessment,
                "enrollment": self.enrollment,
                "answers": {},
            })

    @patch("apps.assessments.serializers.get_user_school", return_value=SimpleNamespace(id="school-a"))
    @patch("apps.assessments.serializers.get_user_role", return_value=UserRole.TEACHER)
    def test_teacher_cannot_award_more_than_question_maximum(self, _role, _school):
        submission = SimpleNamespace(
            id="submission-a",
            assessment=self.assessment,
            assessment_id="exam-a",
            enrollment=self.enrollment,
            status="SUBMITTED",
        )
        user = SimpleNamespace(teacher_profile=SimpleNamespace(id="teacher-a"))
        serializer = AssessmentQuestionScoreSerializer(
            context={"request": SimpleNamespace(user=user)}
        )
        with self.assertRaises(ValidationError):
            serializer.validate({
                "submission": submission,
                "question": self.question,
                "score": Decimal("6"),
            })

    @patch("apps.assessments.serializers.get_user_school", return_value=SimpleNamespace(id="school-a"))
    @patch("apps.assessments.serializers.get_user_role", return_value=UserRole.TEACHER)
    def test_question_score_cannot_cross_assessment(self, _role, _school):
        submission = SimpleNamespace(
            id="submission-a",
            assessment=self.assessment,
            assessment_id="exam-a",
            enrollment=self.enrollment,
            status="SUBMITTED",
        )
        question = SimpleNamespace(assessment_id="exam-b", points=Decimal("5"))
        user = SimpleNamespace(teacher_profile=SimpleNamespace(id="teacher-a"))
        serializer = AssessmentQuestionScoreSerializer(
            context={"request": SimpleNamespace(user=user)}
        )
        with self.assertRaises(ValidationError):
            serializer.validate({
                "submission": submission,
                "question": question,
                "score": Decimal("4"),
            })



class TeacherSubjectClassroomAccessTests(SimpleTestCase):
    @patch("apps.assessments.permissions.TeacherSubject.objects")
    @patch("apps.assessments.permissions.ClassroomTeacherAssignment.objects")
    @patch("apps.assessments.permissions.get_user_role", return_value=UserRole.TEACHER)
    def test_subject_teacher_can_access_assigned_classroom(
        self, _get_role, class_assignments, subject_assignments
    ):
        from apps.assessments.permissions import teacher_can_access_enrollment

        teacher = SimpleNamespace(id="teacher-a", school_id="school-a")
        user = object_with_teacher(teacher)
        class_assignments.filter.return_value.exists.return_value = False
        subject_assignments.filter.return_value.exists.return_value = True

        self.assertTrue(teacher_can_access_classroom(user, "class-a"))
        subject_assignments.filter.assert_called_once_with(
            teacher_id="teacher-a",
            classroom_id="class-a",
            classroom__school_id="school-a",
            academic_year_id=__import__("django").db.models.F("classroom__academic_year_id"),
            term_id=__import__("django").db.models.F("classroom__term_id"),
            is_active=True,
        )

    @patch("apps.assessments.permissions.TeacherSubject.objects")
    @patch("apps.assessments.permissions.ClassroomTeacherAssignment.objects")
    @patch("apps.assessments.permissions.get_user_role", return_value=UserRole.TEACHER)
    def test_subject_teacher_enrollment_access_is_limited_to_its_year_and_term(
        self, _get_role, class_assignments, subject_assignments
    ):
        from apps.assessments.permissions import teacher_can_access_enrollment

        teacher = SimpleNamespace(id="teacher-a", school_id="school-a")
        user = object_with_teacher(teacher)
        class_assignments.filter.return_value.exists.return_value = False
        subject_assignments.filter.return_value.filter.return_value.filter.return_value.exists.return_value = True
        enrollment = SimpleNamespace(
            classroom_id="class-a",
            academic_year_id="year-a",
            term_id="term-a",
        )

        self.assertTrue(teacher_can_access_enrollment(user, enrollment))
        first_filter = subject_assignments.filter.call_args.kwargs
        self.assertEqual(first_filter["teacher_id"], "teacher-a")
        self.assertEqual(first_filter["classroom_id"], "class-a")
        self.assertEqual(first_filter["classroom__school_id"], "school-a")
        self.assertEqual(first_filter["is_active"], True)
        subject_assignments.filter.return_value.filter.assert_any_call(academic_year_id="year-a")
        subject_assignments.filter.return_value.filter.return_value.filter.assert_called_once_with(term_id="term-a")

    @patch("apps.assessments.permissions.TeacherSubject.objects")
    @patch("apps.assessments.permissions.ClassroomTeacherAssignment.objects")
    @patch("apps.assessments.permissions.get_user_role", return_value=UserRole.TEACHER)
    def test_inactive_or_unassigned_subject_teacher_is_denied(
        self, _get_role, class_assignments, subject_assignments
    ):
        teacher = SimpleNamespace(id="teacher-a", school_id="school-a")
        class_assignments.filter.return_value.exists.return_value = False
        subject_assignments.filter.return_value.exists.return_value = False

        self.assertFalse(teacher_can_access_classroom(object_with_teacher(teacher), "class-a"))
