from decimal import Decimal

from django.core.exceptions import ObjectDoesNotExist
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.students.models import Student

from core.constants.assessment import SubmissionStatus

from .models import (
    Assessment,
    AssessmentEvaluation,
    AssessmentQuestion,
    AssessmentQuestionScore,
    AssessmentSection,
    AssessmentSubmission,
    CompetencyEvaluation,
    CriterionScore,
    Rubric,
    RubricCriterion,
)
from .permissions import (
    AssessmentAccessPermission,
    AssessmentQuestionAccessPermission,
    EvaluationAccessPermission,
    SubmissionAccessPermission,
    TeacherOrAdmin,
    UserRole,
    get_user_role,
    get_user_school,
)
from .serializers import (
    AssessmentEvaluationSerializer,
    AssessmentQuestionSerializer,
    AssessmentQuestionStudentSerializer,
    AssessmentQuestionScoreSerializer,
    AssessmentSectionSerializer,
    AssessmentSectionStudentSerializer,
    AssessmentSerializer,
    AssessmentSubmissionSerializer,
    CompetencyEvaluationSerializer,
    CriterionScoreSerializer,
    RubricCriterionSerializer,
    RubricSerializer,
)


class SchoolScopedQuerysetMixin:
    def school_for_user(self):
        return get_user_school(self.request.user)

    def filter_school(self, queryset, school_field):
        role = get_user_role(self.request.user)
        if role == UserRole.ADMIN:
            school = self.school_for_user()
            if school is None:
                return queryset
            return queryset.filter(**{school_field: school})

        school = self.school_for_user()
        if school is None:
            raise PermissionDenied("Your account is not associated with an institution.")
        return queryset.filter(**{school_field: school})


class AssessmentViewSet(SchoolScopedQuerysetMixin, viewsets.ModelViewSet):
    serializer_class = AssessmentSerializer
    permission_classes = [AssessmentAccessPermission]

    def get_queryset(self):
        queryset = Assessment.objects.select_related(
            "teacher__user", "teacher__school", "lesson_session",
            "lesson_session__timetable_entry__teacher_subject__subject",
            "lesson_session__timetable_entry__classroom",
            "lesson_session__timetable_entry__classroom__academic_year",
            "lesson_session__timetable_entry__classroom__term",
        ).prefetch_related("rubric__criteria")
        role = get_user_role(self.request.user)
        if role == UserRole.STUDENT:
            try:
                student = self.request.user.student_profile
            except ObjectDoesNotExist as exc:
                raise PermissionDenied("Student profile not found.") from exc
            return queryset.filter(
                status="PUBLISHED",
                lesson_session__timetable_entry__classroom__enrollments__student=student,
            ).distinct()
        queryset = self.filter_school(queryset, "teacher__school")
        if role == UserRole.TEACHER:
            teacher = getattr(self.request.user, "teacher_profile", None)
            if teacher is None:
                raise PermissionDenied("Teacher profile not found.")
            queryset = queryset.filter(
                teacher_id=teacher.id,
            ).distinct()
        return queryset

    def perform_create(self, serializer):
        if get_user_role(self.request.user) == UserRole.ADMIN:
            serializer.save()
            return
        try:
            teacher = self.request.user.teacher_profile
        except ObjectDoesNotExist as exc:
            raise PermissionDenied("Only teachers can create assessments.") from exc
        lesson_session = serializer.validated_data.get("lesson_session")
        if (
            lesson_session is None
            or lesson_session.teacher_id != self.request.user.id
            or lesson_session.timetable_entry.teacher_subject.teacher_id != teacher.id
            or not lesson_session.timetable_entry.teacher_subject.is_active
            or lesson_session.timetable_entry.teacher_subject.start_date > lesson_session.lesson_date
            or (
                lesson_session.timetable_entry.teacher_subject.end_date is not None
                and lesson_session.timetable_entry.teacher_subject.end_date < lesson_session.lesson_date
            )
        ):
            raise PermissionDenied("You are not assigned to this lesson through an active teacher-subject assignment.")
        serializer.save(teacher=teacher)



class AssessmentSectionViewSet(SchoolScopedQuerysetMixin, viewsets.ModelViewSet):
    serializer_class = AssessmentSectionSerializer
    permission_classes = [AssessmentQuestionAccessPermission]

    def get_serializer_class(self):
        if get_user_role(self.request.user) == UserRole.STUDENT:
            return AssessmentSectionStudentSerializer
        return AssessmentSectionSerializer

    def get_queryset(self):
        queryset = AssessmentSection.objects.select_related("assessment__teacher__school")
        role = get_user_role(self.request.user)
        if role == UserRole.STUDENT:
            try:
                student = self.request.user.student_profile
            except ObjectDoesNotExist as exc:
                raise PermissionDenied("Student profile not found.") from exc
            queryset = queryset.filter(
                assessment__status="PUBLISHED",
                assessment__lesson_session__timetable_entry__classroom__enrollments__student=student,
            ).distinct()
        else:
            queryset = self.filter_school(queryset, "assessment__teacher__school")
            if role == UserRole.TEACHER:
                teacher = getattr(self.request.user, "teacher_profile", None)
                if teacher is None:
                    raise PermissionDenied("Teacher profile not found.")
                queryset = queryset.filter(assessment__teacher_id=teacher.id)
        assessment_id = self.request.query_params.get("assessment")
        if assessment_id:
            queryset = queryset.filter(assessment_id=assessment_id)
        return queryset

    def perform_update(self, serializer):
        if serializer.instance.assessment.status != "DRAFT":
            raise PermissionDenied("Paper sections cannot be changed after publication.")
        serializer.save()

    def perform_destroy(self, instance):
        if instance.assessment.status != "DRAFT":
            raise PermissionDenied("Paper sections cannot be deleted after publication.")
        instance.delete()


class AssessmentQuestionViewSet(SchoolScopedQuerysetMixin, viewsets.ModelViewSet):
    serializer_class = AssessmentQuestionSerializer
    permission_classes = [AssessmentQuestionAccessPermission]

    def get_serializer_class(self):
        if get_user_role(self.request.user) == UserRole.STUDENT:
            return AssessmentQuestionStudentSerializer
        return AssessmentQuestionSerializer

    def get_queryset(self):
        queryset = AssessmentQuestion.objects.select_related("assessment__teacher__school", "section")
        role = get_user_role(self.request.user)
        if role == UserRole.STUDENT:
            try:
                student = self.request.user.student_profile
            except ObjectDoesNotExist as exc:
                raise PermissionDenied("Student profile not found.") from exc
            queryset = queryset.filter(
                assessment__status="PUBLISHED",
                assessment__lesson_session__timetable_entry__classroom__enrollments__student=student,
            ).distinct()
        else:
            queryset = self.filter_school(queryset, "assessment__teacher__school")
            if role == UserRole.TEACHER:
                teacher = getattr(self.request.user, "teacher_profile", None)
                if teacher is None:
                    raise PermissionDenied("Teacher profile not found.")
                queryset = queryset.filter(assessment__teacher_id=teacher.id)
        assessment_id = self.request.query_params.get("assessment")
        if assessment_id:
            queryset = queryset.filter(assessment_id=assessment_id)
        return queryset

    def perform_update(self, serializer):
        if serializer.instance.assessment.status != "DRAFT":
            raise PermissionDenied("Quiz questions cannot be changed after the assessment is published.")
        serializer.save()

    def perform_destroy(self, instance):
        if instance.assessment.status != "DRAFT":
            raise PermissionDenied("Quiz questions cannot be deleted after the assessment is published.")
        instance.delete()


class AssessmentQuestionScoreViewSet(SchoolScopedQuerysetMixin, viewsets.ModelViewSet):
    serializer_class = AssessmentQuestionScoreSerializer
    permission_classes = [TeacherOrAdmin]

    def get_queryset(self):
        queryset = AssessmentQuestionScore.objects.select_related(
            "submission__assessment__teacher__school",
            "submission__enrollment__student__school",
            "question",
            "marked_by",
        )
        queryset = self.filter_school(queryset, "submission__enrollment__student__school")
        if get_user_role(self.request.user) == UserRole.TEACHER:
            teacher = getattr(self.request.user, "teacher_profile", None)
            if teacher is None:
                raise PermissionDenied("Teacher profile not found.")
            queryset = queryset.filter(submission__assessment__teacher_id=teacher.id)
        submission_id = self.request.query_params.get("submission")
        if submission_id:
            queryset = queryset.filter(submission_id=submission_id)
        return queryset

    def perform_create(self, serializer):
        serializer.save(marked_by=self.request.user)

    def perform_update(self, serializer):
        serializer.save(marked_by=self.request.user)


class AssessmentSubmissionViewSet(SchoolScopedQuerysetMixin, viewsets.ModelViewSet):
    serializer_class = AssessmentSubmissionSerializer
    permission_classes = [SubmissionAccessPermission]

    def get_queryset(self):
        queryset = AssessmentSubmission.objects.select_related(
            "assessment__teacher__school",
            "assessment__lesson_session__timetable_entry__teacher_subject__subject",
            "assessment__lesson_session__timetable_entry__classroom",
            "assessment",
            "enrollment__student__user",
            "enrollment__student__school",
            "enrollment__classroom",
            "enrollment__academic_year",
            "enrollment__term",
            "submitted_by",
        )
        role = get_user_role(self.request.user)
        if role == UserRole.STUDENT:
            return queryset.filter(enrollment__student__user=self.request.user)
        if role == UserRole.PARENT:
            return queryset.filter(
                enrollment__student__parent_relationships__parent__user=self.request.user,
                enrollment__student__parent_relationships__can_view_reports=True,
            ).distinct()
        queryset = self.filter_school(queryset, "enrollment__student__school")
        if role == UserRole.TEACHER:
            teacher = getattr(self.request.user, "teacher_profile", None)
            if teacher is None:
                raise PermissionDenied("Teacher profile not found.")
            queryset = queryset.filter(
                assessment__teacher_id=teacher.id,
            ).distinct()
        student_id = self.request.query_params.get("student")
        if student_id:
            queryset = queryset.filter(enrollment__student_id=student_id)
        academic_year_id = self.request.query_params.get("academic_year")
        if academic_year_id:
            queryset = queryset.filter(enrollment__academic_year_id=academic_year_id)
        term_id = self.request.query_params.get("term")
        if term_id:
            queryset = queryset.filter(enrollment__term_id=term_id)
        return queryset

    def perform_create(self, serializer):
        role = get_user_role(self.request.user)
        if role == UserRole.STUDENT:
            try:
                student = self.request.user.student_profile
            except ObjectDoesNotExist as exc:
                raise PermissionDenied("Student profile not found.") from exc
            enrollment = serializer.validated_data.get("enrollment")
            if enrollment is None or enrollment.student_id != student.id:
                raise PermissionDenied("You can only submit work for your own enrollment.")
        elif role == UserRole.TEACHER:
            enrollment = serializer.validated_data.get("enrollment")
            teacher = self.request.user.teacher_profile
            assessment = serializer.validated_data.get("assessment")
            if (
                enrollment is None
                or assessment is None
                or assessment.teacher_id != teacher.id
                or enrollment.classroom_id != assessment.lesson_session.timetable_entry.classroom_id
            ):
                raise PermissionDenied("You can only manage submissions for your own assessment and its classroom.")
        submission = serializer.save(submitted_by=self.request.user)
        if role == UserRole.STUDENT:
            self._mark_submitted(submission)
            if submission.assessment.assessment_type == "QUIZ":
                self._auto_grade_quiz(submission)

    @staticmethod
    def _mark_submitted(submission):
        submission.status = SubmissionStatus.SUBMITTED
        submission.submitted_at = timezone.now()
        due_date = submission.assessment.due_date
        submission.is_late = bool(due_date and timezone.localdate() > due_date)
        submission.save(update_fields=["status", "submitted_at", "is_late", "updated_at"])

    @staticmethod
    @transaction.atomic
    def _auto_grade_quiz(submission):
        questions = list(
            AssessmentQuestion.objects.filter(assessment=submission.assessment).order_by("sequence")
        )
        answers = submission.answers or {}
        maximum_score = sum((question.points for question in questions), Decimal("0"))
        earned_score = sum(
            (
                question.points
                for question in questions
                if answers.get(str(question.id)) == question.correct_option_index
            ),
            Decimal("0"),
        )
        percentage = (
            (earned_score / maximum_score * Decimal("100")).quantize(Decimal("0.01"))
            if maximum_score
            else Decimal("0.00")
        )
        now = timezone.now()
        submission.auto_score = earned_score
        submission.auto_graded = True
        submission.status = SubmissionStatus.GRADED
        submission.save(
            update_fields=["auto_score", "auto_graded", "status", "updated_at"]
        )
        AssessmentEvaluation.objects.create(
            submission=submission,
            total_score=earned_score,
            percentage=percentage,
            published=True,
            published_at=now,
        )

    def perform_update(self, serializer):
        role = get_user_role(self.request.user)
        if role == UserRole.STUDENT:
            submission = self.get_object()
            if submission.enrollment.student.user_id != self.request.user.id:
                raise PermissionDenied("You can only edit your own submission.")
            if submission.status == SubmissionStatus.GRADED:
                raise PermissionDenied("A graded submission cannot be edited.")
            if submission.status == SubmissionStatus.SUBMITTED and not submission.assessment.allow_resubmission:
                raise PermissionDenied("This assessment does not allow resubmission.")
        elif role == UserRole.TEACHER:
            if serializer.instance.assessment.teacher_id != self.request.user.teacher_profile.id:
                raise PermissionDenied("You can only manage submissions for your own assessments.")
        submission = serializer.save()
        if role == UserRole.STUDENT:
            self._mark_submitted(submission)


class RubricViewSet(SchoolScopedQuerysetMixin, viewsets.ModelViewSet):
    serializer_class = RubricSerializer
    permission_classes = [TeacherOrAdmin]

    def get_queryset(self):
        queryset = Rubric.objects.select_related("assessment__teacher__school").prefetch_related("criteria")
        queryset = self.filter_school(queryset, "assessment__teacher__school")
        if get_user_role(self.request.user) == UserRole.TEACHER:
            teacher = getattr(self.request.user, "teacher_profile", None)
            if teacher is None:
                raise PermissionDenied("Teacher profile not found.")
            queryset = queryset.filter(
                assessment__teacher_id=teacher.id,
            ).distinct()
        return queryset


class RubricCriterionViewSet(SchoolScopedQuerysetMixin, viewsets.ModelViewSet):
    serializer_class = RubricCriterionSerializer
    permission_classes = [TeacherOrAdmin]

    def get_queryset(self):
        queryset = RubricCriterion.objects.select_related("rubric__assessment__teacher__school")
        queryset = self.filter_school(queryset, "rubric__assessment__teacher__school")
        if get_user_role(self.request.user) == UserRole.TEACHER:
            teacher = getattr(self.request.user, "teacher_profile", None)
            if teacher is None:
                raise PermissionDenied("Teacher profile not found.")
            queryset = queryset.filter(
                rubric__assessment__teacher_id=teacher.id,
            ).distinct()
        return queryset


class AssessmentEvaluationViewSet(SchoolScopedQuerysetMixin, viewsets.ModelViewSet):
    serializer_class = AssessmentEvaluationSerializer
    permission_classes = [EvaluationAccessPermission]

    def get_queryset(self):
        queryset = AssessmentEvaluation.objects.select_related(
            "submission__assessment__teacher__school",
            "submission__enrollment__student__user",
        ).prefetch_related("criterion_scores", "competency_evaluations__competency", "submission__question_scores__question")
        role = get_user_role(self.request.user)
        if role == UserRole.STUDENT:
            queryset = queryset.filter(
                submission__enrollment__student__user=self.request.user,
                published=True,
            )
        else:
            queryset = self.filter_school(queryset, "submission__enrollment__student__school")
            if role == UserRole.TEACHER:
                teacher = getattr(self.request.user, "teacher_profile", None)
                if teacher is None:
                    raise PermissionDenied("Teacher profile not found.")
                queryset = queryset.filter(
                    submission__assessment__teacher_id=teacher.id,
                ).distinct()

        submission_id = self.request.query_params.get("submission")
        if submission_id:
            queryset = queryset.filter(submission_id=submission_id)
        return queryset

    def perform_create(self, serializer):
        if get_user_role(self.request.user) == UserRole.TEACHER:
            submission = serializer.validated_data.get("submission")
            if submission is None or submission.assessment.teacher_id != self.request.user.teacher_profile.id:
                raise PermissionDenied("You can only evaluate submissions for your own assessments.")
        evaluation = serializer.save()
        self._recalculate(evaluation)

    def perform_update(self, serializer):
        if get_user_role(self.request.user) == UserRole.TEACHER:
            if serializer.instance.submission.assessment.teacher_id != self.request.user.teacher_profile.id:
                raise PermissionDenied("You can only update evaluations for your own assessments.")
        evaluation = serializer.save()
        self._recalculate(evaluation)

    @transaction.atomic
    def _recalculate(self, evaluation):
        submission = evaluation.submission
        if submission.assessment.assessment_type == "EXAM":
            total = submission.question_scores.aggregate(total=Sum("score"))["total"] or 0
        else:
            total = evaluation.criterion_scores.aggregate(total=Sum("score"))["total"] or 0
        maximum = submission.assessment.maximum_score
        if maximum is None:
            rubric = getattr(submission.assessment, "rubric", None)
            maximum = rubric.criteria.aggregate(total=Sum("maximum_score"))["total"] if rubric else 0
        evaluation.total_score = total
        evaluation.percentage = (total / maximum * 100) if maximum else None
        evaluation.save(update_fields=["total_score", "percentage", "updated_at"])

    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        evaluation = self.get_object()
        submission = evaluation.submission
        has_marks = (
            submission.question_scores.exists()
            if submission.assessment.assessment_type == "EXAM"
            else evaluation.criterion_scores.exists()
        )
        if not has_marks:
            return Response(
                {"detail": "An evaluation must have marks before publishing."},
                status=400,
            )
        if submission.assessment.assessment_type == "EXAM":
            question_count = submission.assessment.questions.count()
            marked_count = submission.question_scores.count()
            if marked_count != question_count:
                return Response(
                    {"detail": "Mark every examination question before publishing the result."},
                    status=400,
                )

        self._recalculate(evaluation)
        evaluation.published = True
        evaluation.published_at = timezone.now()
        evaluation.submission.status = SubmissionStatus.GRADED
        evaluation.submission.save(update_fields=["status", "updated_at"])
        evaluation.save(update_fields=["published", "published_at", "updated_at"])
        return Response(self.get_serializer(evaluation).data)


class CriterionScoreViewSet(SchoolScopedQuerysetMixin, viewsets.ModelViewSet):
    serializer_class = CriterionScoreSerializer
    permission_classes = [EvaluationAccessPermission]

    def get_queryset(self):
        queryset = CriterionScore.objects.select_related(
            "criterion",
            "evaluation__submission__assessment__teacher__school",
            "evaluation__submission__enrollment__student__school",
        )
        queryset = self.filter_school(queryset, "evaluation__submission__enrollment__student__school")
        role = get_user_role(self.request.user)
        if role == UserRole.STUDENT:
            queryset = queryset.filter(
                evaluation__submission__enrollment__student__user=self.request.user,
                evaluation__published=True,
            )
        elif role == UserRole.TEACHER:
            teacher = getattr(self.request.user, "teacher_profile", None)
            if teacher is None:
                raise PermissionDenied("Teacher profile not found.")
            queryset = queryset.filter(
                evaluation__submission__assessment__teacher_id=teacher.id,
            ).distinct()
        return queryset

    def _validate_score(self, score, criterion):
        if score is not None and score < 0:
            raise PermissionDenied("Score cannot be negative.")
        if score is not None and criterion is not None and score > criterion.maximum_score:
            raise PermissionDenied("Score cannot exceed the criterion maximum.")

    def perform_create(self, serializer):
        if get_user_role(self.request.user) == UserRole.TEACHER:
            evaluation = serializer.validated_data.get("evaluation")
            if evaluation is None or evaluation.submission.assessment.teacher_id != self.request.user.teacher_profile.id:
                raise PermissionDenied("You can only manage evaluation records for your own assessments.")
        self._validate_score(serializer.validated_data.get("score"), serializer.validated_data.get("criterion"))
        serializer.save()
        self._recalculate(serializer.instance.evaluation)

    def perform_update(self, serializer):
        if get_user_role(self.request.user) == UserRole.TEACHER:
            if serializer.instance.evaluation.submission.assessment.teacher_id != self.request.user.teacher_profile.id:
                raise PermissionDenied("You can only update evaluation records for your own assessments.")
        self._validate_score(
            serializer.validated_data.get("score", serializer.instance.score),
            serializer.validated_data.get("criterion", serializer.instance.criterion),
        )
        serializer.save()
        self._recalculate(serializer.instance.evaluation)

    @staticmethod
    def _recalculate(evaluation):
        total = evaluation.criterion_scores.aggregate(total=Sum("score"))["total"] or 0
        maximum = evaluation.submission.assessment.maximum_score
        if maximum is None:
            maximum = evaluation.submission.assessment.rubric.criteria.aggregate(total=Sum("maximum_score"))["total"] or 0
        evaluation.total_score = total
        evaluation.percentage = (total / maximum * 100) if maximum else None
        evaluation.save(update_fields=["total_score", "percentage", "updated_at"])


class CompetencyEvaluationViewSet(SchoolScopedQuerysetMixin, viewsets.ModelViewSet):
    serializer_class = CompetencyEvaluationSerializer
    permission_classes = [EvaluationAccessPermission]

    def get_queryset(self):
        queryset = CompetencyEvaluation.objects.select_related(
            "competency",
            "evaluation__submission__assessment__teacher__school",
            "evaluation__submission__enrollment__student__school",
        )
        queryset = self.filter_school(queryset, "evaluation__submission__enrollment__student__school")
        role = get_user_role(self.request.user)
        if role == UserRole.STUDENT:
            queryset = queryset.filter(
                evaluation__submission__enrollment__student__user=self.request.user,
                evaluation__published=True,
            )
        elif role == UserRole.TEACHER:
            teacher = getattr(self.request.user, "teacher_profile", None)
            if teacher is None:
                raise PermissionDenied("Teacher profile not found.")
            queryset = queryset.filter(
                evaluation__submission__assessment__teacher_id=teacher.id,
            ).distinct()
        return queryset

    def perform_create(self, serializer):
        if get_user_role(self.request.user) == UserRole.TEACHER:
            evaluation = serializer.validated_data.get("evaluation")
            if evaluation is None or evaluation.submission.assessment.teacher_id != self.request.user.teacher_profile.id:
                raise PermissionDenied("You can only manage evaluation records for your own assessments.")
        serializer.save()

    def perform_update(self, serializer):
        if get_user_role(self.request.user) == UserRole.TEACHER:
            if serializer.instance.evaluation.submission.assessment.teacher_id != self.request.user.teacher_profile.id:
                raise PermissionDenied("You can only update evaluation records for your own assessments.")
        serializer.save()


class DashboardSummaryView(SchoolScopedQuerysetMixin, viewsets.ViewSet):
    permission_classes = [permissions.IsAuthenticated]

    def list(self, request):
        school = self.school_for_user()
        role = get_user_role(request.user)

        if role not in {UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT}:
            raise PermissionDenied("Your account does not have dashboard access.")

        students = Student.objects.filter(is_active=True)
        assessments = Assessment.objects.all()
        submissions = AssessmentSubmission.objects.all()
        evaluations = AssessmentEvaluation.objects.all()

        if role == UserRole.STUDENT:
            students = students.filter(user=request.user)
            submissions = submissions.filter(enrollment__student__user=request.user)
            evaluations = evaluations.filter(submission__enrollment__student__user=request.user)
            assessments = assessments.filter(
                status="PUBLISHED",
                lesson_session__timetable_entry__classroom__enrollments__student__user=request.user,
            ).distinct()
        elif school is not None:
            students = students.filter(school=school)
            assessments = assessments.filter(teacher__school=school)
            submissions = submissions.filter(enrollment__student__school=school)
            evaluations = evaluations.filter(submission__enrollment__student__school=school)
            if role == UserRole.TEACHER:
                teacher = getattr(request.user, "teacher_profile", None)
                if teacher is None:
                    raise PermissionDenied("Teacher profile not found.")
                assessments = assessments.filter(
                    teacher_id=teacher.id,
                ).distinct()
                submissions = submissions.filter(
                    assessment__teacher_id=teacher.id,
                ).distinct()
                evaluations = evaluations.filter(
                    submission__assessment__teacher_id=teacher.id,
                ).distinct()

        return Response({
            "students": students.count(),
            "assessments": assessments.count(),
            "submissions": submissions.count(),
            "evaluations": evaluations.count(),
            "published_evaluations": evaluations.filter(published=True).count(),
            "upcoming_assessments": assessments.filter(due_date__gte=timezone.localdate()).count(),
        })
