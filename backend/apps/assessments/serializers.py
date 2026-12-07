from pathlib import Path

from django.conf import settings
from rest_framework import serializers

from .models import (
    Assessment,
    AssessmentEvaluation,
    AssessmentQuestion,
    AssessmentQuestionType,
    AssessmentQuestionScore,
    AssessmentSection,
    AssessmentSubmission,
    CompetencyEvaluation,
    CriterionScore,
    Rubric,
    RubricCriterion,
)
from .permissions import UserRole, get_user_role, get_user_school



ALLOWED_ASSESSMENT_FILE_EXTENSIONS = {
    ".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".csv", ".txt", ".rtf",
}
OFFICE_OPEN_XML_EXTENSIONS = {".docx", ".pptx", ".xlsx"}
OLE_OFFICE_EXTENSIONS = {".doc", ".ppt", ".xls"}
OLE_FILE_SIGNATURE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"


def validate_assessment_document(upload, field_name):
    """Validate document extension, size, and basic file signature before storage."""
    extension = Path(upload.name).suffix.lower()
    if extension not in ALLOWED_ASSESSMENT_FILE_EXTENSIONS:
        raise serializers.ValidationError({
            field_name: "Use a PDF, Office document, CSV, TXT, or RTF file."
        })
    if upload.size > 20 * 1024 * 1024:
        raise serializers.ValidationError({field_name: "Files must be 20 MB or smaller."})

    upload.seek(0)
    header = upload.read(4096)
    upload.seek(0)

    if extension == ".pdf" and not header.startswith(b"%PDF-"):
        raise serializers.ValidationError({field_name: "The uploaded file is not a valid PDF document."})
    if extension in OFFICE_OPEN_XML_EXTENSIONS and not header.startswith(b"PK\x03\x04"):
        raise serializers.ValidationError({field_name: "The uploaded file does not match its Office document extension."})
    if extension in OLE_OFFICE_EXTENSIONS and not header.startswith(OLE_FILE_SIGNATURE):
        raise serializers.ValidationError({field_name: "The uploaded file does not match its Office document extension."})
    if extension == ".rtf" and not header.lstrip().startswith(b"{\\rtf"):
        raise serializers.ValidationError({field_name: "The uploaded file is not a valid RTF document."})
    if extension in {".txt", ".csv"} and b"\x00" in header:
        raise serializers.ValidationError({field_name: "Text and CSV uploads cannot contain binary data."})

    return upload


class RubricCriterionSerializer(serializers.ModelSerializer):
    def validate_rubric(self, rubric):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        role = get_user_role(user)
        school = get_user_school(user)
        assessment = rubric.assessment

        if school is not None and assessment.teacher.school_id != school.id:
            raise serializers.ValidationError("The rubric belongs to another institution.")

        if role == UserRole.TEACHER:
            teacher = getattr(user, "teacher_profile", None)
            if teacher is None or assessment.teacher_id != teacher.id:
                raise serializers.ValidationError("Teachers can only add criteria to their own assessment rubrics.")

        return rubric

    class Meta:
        model = RubricCriterion
        fields = ["id", "rubric", "title", "description", "maximum_score", "sequence"]
        read_only_fields = ["id"]



class AssessmentSectionSerializer(serializers.ModelSerializer):
    def validate(self, attrs):
        assessment = attrs.get("assessment", getattr(self.instance, "assessment", None))
        if assessment is None:
            raise serializers.ValidationError({"assessment": "Select an assessment."})
        request = self.context.get("request")
        user = getattr(request, "user", None)
        role = get_user_role(user)
        school = get_user_school(user)
        if school is not None and assessment.teacher.school_id != school.id:
            raise serializers.ValidationError({"assessment": "The assessment belongs to another institution."})
        if role == UserRole.TEACHER:
            teacher = getattr(user, "teacher_profile", None)
            if teacher is None or assessment.teacher_id != teacher.id:
                raise serializers.ValidationError({"assessment": "Teachers can only manage sections for their own assessments."})
        if assessment.assessment_type not in {"EXAM", "QUIZ"}:
            raise serializers.ValidationError({"assessment": "Sections are supported for examinations and quizzes."})
        if assessment.status != "DRAFT":
            raise serializers.ValidationError({"assessment": "Paper sections can only be changed while the assessment is a draft."})
        if self.instance is not None and assessment.id != self.instance.assessment_id:
            raise serializers.ValidationError({"assessment": "A section cannot be moved to another assessment."})
        return attrs

    class Meta:
        model = AssessmentSection
        fields = ["id", "assessment", "title", "instructions", "sequence"]
        read_only_fields = ["id"]


class AssessmentSectionStudentSerializer(serializers.ModelSerializer):
    class Meta:
        model = AssessmentSection
        fields = ["id", "assessment", "title", "instructions", "sequence"]
        read_only_fields = fields


class AssessmentQuestionSerializer(serializers.ModelSerializer):
    section_title = serializers.CharField(source="section.title", read_only=True, allow_null=True)
    correct_option_index = serializers.IntegerField(required=False, allow_null=True)

    def validate(self, attrs):
        assessment = attrs.get("assessment", getattr(self.instance, "assessment", None))
        question_type = attrs.get("question_type", getattr(self.instance, "question_type", AssessmentQuestionType.MULTIPLE_CHOICE))
        options = attrs.get("options", getattr(self.instance, "options", []))
        correct_index = attrs.get("correct_option_index", getattr(self.instance, "correct_option_index", None))
        points = attrs.get("points", getattr(self.instance, "points", None))
        section = attrs.get("section", getattr(self.instance, "section", None))

        if assessment is None:
            raise serializers.ValidationError({"assessment": "Select an assessment."})
        if question_type not in AssessmentQuestionType.values:
            raise serializers.ValidationError({"question_type": "Choose a supported question type."})
        if points is None or points <= 0:
            raise serializers.ValidationError({"points": "Question marks must be greater than zero."})
        if not isinstance(options, list):
            raise serializers.ValidationError({"options": "Options must be a list."})
        if any(not isinstance(option, str) or not option.strip() for option in options):
            raise serializers.ValidationError({"options": "Every option must contain text."})

        if question_type in {AssessmentQuestionType.MULTIPLE_CHOICE, AssessmentQuestionType.TRUE_FALSE}:
            if len(options) < 2:
                raise serializers.ValidationError({"options": "Objective questions need at least two options."})
            if question_type == AssessmentQuestionType.TRUE_FALSE and len(options) != 2:
                raise serializers.ValidationError({"options": "True/false questions must have exactly two options."})
            if correct_index is None or correct_index < 0 or correct_index >= len(options):
                raise serializers.ValidationError({"correct_option_index": "Choose the correct option."})
        else:
            if options:
                raise serializers.ValidationError({"options": "Written and file-response questions do not use answer options."})
            if correct_index is not None:
                raise serializers.ValidationError({"correct_option_index": "Only objective questions have a correct option index."})

        if assessment.assessment_type not in {"QUIZ", "EXAM"}:
            raise serializers.ValidationError({"assessment": "Questions can only be added to quizzes and examinations."})
        if assessment.assessment_type == "QUIZ" and question_type != AssessmentQuestionType.MULTIPLE_CHOICE:
            raise serializers.ValidationError({"question_type": "The current auto-graded quiz workflow supports multiple-choice questions only."})
        if assessment.status != "DRAFT":
            raise serializers.ValidationError({"assessment": "Questions can only be changed while the assessment is a draft."})
        if section is not None and section.assessment_id != assessment.id:
            raise serializers.ValidationError({"section": "The section must belong to the selected assessment."})

        request = self.context.get("request")
        user = getattr(request, "user", None)
        role = get_user_role(user)
        school = get_user_school(user)
        if school is not None and assessment.teacher.school_id != school.id:
            raise serializers.ValidationError({"assessment": "The assessment belongs to another institution."})
        if role == UserRole.TEACHER:
            teacher = getattr(user, "teacher_profile", None)
            if teacher is None or assessment.teacher_id != teacher.id:
                raise serializers.ValidationError({"assessment": "Teachers can only add questions to their own assessments."})
        if self.instance is not None and assessment.id != self.instance.assessment_id:
            raise serializers.ValidationError({"assessment": "A question cannot be moved to another assessment."})
        return attrs

    class Meta:
        model = AssessmentQuestion
        fields = ["id", "assessment", "section", "section_title", "prompt", "question_type", "options", "correct_option_index", "expected_answer", "points", "sequence"]
        read_only_fields = ["id"]


class AssessmentQuestionStudentSerializer(serializers.ModelSerializer):
    """Student-safe paper question; never returns answer keys or expected answers."""

    section_title = serializers.CharField(source="section.title", read_only=True, allow_null=True)

    class Meta:
        model = AssessmentQuestion
        fields = ["id", "assessment", "section", "section_title", "prompt", "question_type", "options", "points", "sequence"]
        read_only_fields = fields


class RubricSerializer(serializers.ModelSerializer):
    criteria = RubricCriterionSerializer(many=True, read_only=True)

    def validate_assessment(self, assessment):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        role = get_user_role(user)
        school = get_user_school(user)

        if school is not None and assessment.teacher.school_id != school.id:
            raise serializers.ValidationError("The assessment belongs to another institution.")

        if role == UserRole.TEACHER:
            teacher = getattr(user, "teacher_profile", None)
            if teacher is None or assessment.teacher_id != teacher.id:
                raise serializers.ValidationError("Teachers can only create rubrics for their own assessments.")

        if self.instance is not None and assessment.id != self.instance.assessment_id:
            raise serializers.ValidationError("A rubric cannot be moved to another assessment.")

        if self.instance is None and Rubric.objects.filter(assessment=assessment).exists():
            raise serializers.ValidationError("This assessment already has a rubric.")

        return assessment

    class Meta:
        model = Rubric
        fields = ["id", "assessment", "title", "description", "criteria"]
        read_only_fields = ["id", "criteria"]


class AssessmentSerializer(serializers.ModelSerializer):
    rubric = RubricSerializer(read_only=True)
    teacher_name = serializers.CharField(source="teacher.user.full_name", read_only=True)
    subject_name = serializers.CharField(source="lesson_session.timetable_entry.teacher_subject.subject.name", read_only=True)
    classroom_name = serializers.CharField(source="lesson_session.timetable_entry.classroom.name", read_only=True)
    classroom_id = serializers.UUIDField(source="lesson_session.timetable_entry.classroom_id", read_only=True)
    academic_year_id = serializers.UUIDField(source="lesson_session.timetable_entry.classroom.academic_year_id", read_only=True)
    academic_year_name = serializers.CharField(source="lesson_session.timetable_entry.classroom.academic_year.name", read_only=True)
    term_id = serializers.UUIDField(source="lesson_session.timetable_entry.classroom.term_id", read_only=True)
    term_name = serializers.CharField(source="lesson_session.timetable_entry.classroom.term.name", read_only=True)
    lesson_session_title = serializers.SerializerMethodField()

    def get_lesson_session_title(self, obj):
        return str(obj.lesson_session)

    def validate(self, attrs):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        role = get_user_role(user)
        school = get_user_school(user)

        lesson = attrs.get("lesson_session", getattr(self.instance, "lesson_session", None))
        teacher = attrs.get("teacher", getattr(self.instance, "teacher", None))
        assignment_file = attrs.get("assignment_file")
        if assignment_file is not None:
            if not settings.DEBUG and not getattr(settings, "MEDIA_STORAGE_CONFIGURED", False):
                raise serializers.ValidationError({"assignment_file": "Private file storage is not configured for production uploads."})
            validate_assessment_document(assignment_file, "assignment_file")

        if role == UserRole.ADMIN and teacher is None:
            raise serializers.ValidationError({"teacher": "Select the teacher responsible for this assessment."})
        if school is not None and teacher is not None and teacher.school_id != school.id:
            raise serializers.ValidationError({"teacher": "You can only create assessments for teachers in your institution."})

        if role == UserRole.TEACHER:
            current_teacher = getattr(user, "teacher_profile", None)
            if current_teacher is None:
                raise serializers.ValidationError({"teacher": "Your teacher profile could not be found."})
            if teacher is not None and teacher != current_teacher:
                raise serializers.ValidationError({"teacher": "Teachers can only manage their own assessments."})
            if lesson is not None and lesson.timetable_entry.teacher_subject.teacher_id != current_teacher.id:
                raise serializers.ValidationError({"lesson_session": "You can only create assessments for lessons assigned to you."})
            attrs["teacher"] = current_teacher
            teacher = current_teacher

        if lesson is not None and teacher is not None:
            assignment = lesson.timetable_entry.teacher_subject
            if assignment.teacher_id != teacher.id or lesson.teacher_id != teacher.user_id:
                raise serializers.ValidationError({"teacher": "The assessment teacher must be the teacher assigned to this lesson."})
            if lesson.timetable_entry.classroom.school_id != teacher.school_id:
                raise serializers.ValidationError("The assessment lesson and teacher must belong to the same institution.")
            if (
                not assignment.is_active
                or assignment.start_date > lesson.lesson_date
                or (assignment.end_date is not None and assignment.end_date < lesson.lesson_date)
            ):
                raise serializers.ValidationError({"lesson_session": "The lesson's teacher-subject assignment was not active on the lesson date."})

        return attrs

    class Meta:
        model = Assessment
        extra_kwargs = {"teacher": {"required": False}}
        fields = [
            "id", "lesson_session", "lesson_session_title", "teacher", "teacher_name", "subject_name", "classroom_name", "classroom_id", "academic_year_id", "academic_year_name", "term_id", "term_name",
            "topic", "title", "description", "assessment_type", "status", "due_date",
            "maximum_score", "allow_resubmission", "assignment_file", "rubric", "created_at", "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at"]


class AssessmentSubmissionSerializer(serializers.ModelSerializer):
    student_name = serializers.CharField(source="enrollment.student.user.full_name", read_only=True)
    admission_number = serializers.CharField(source="enrollment.student.admission_number", read_only=True)
    assessment_title = serializers.CharField(source="assessment.title", read_only=True)
    assessment_topic = serializers.CharField(source="assessment.topic", read_only=True)
    subject_name = serializers.CharField(source="assessment.lesson_session.timetable_entry.teacher_subject.subject.name", read_only=True)
    classroom_name = serializers.CharField(source="enrollment.classroom.name", read_only=True)
    academic_year_name = serializers.CharField(source="enrollment.academic_year.name", read_only=True)
    term_name = serializers.CharField(source="enrollment.term.name", read_only=True)
    assessment_type = serializers.CharField(source="assessment.assessment_type", read_only=True)
    assessment_due_date = serializers.DateField(source="assessment.due_date", read_only=True)
    assessment_status = serializers.CharField(source="assessment.status", read_only=True)

    def validate(self, attrs):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        role = get_user_role(user)

        assessment = attrs.get("assessment", getattr(self.instance, "assessment", None))
        enrollment = attrs.get("enrollment", getattr(self.instance, "enrollment", None))

        submission_file = attrs.get("submission_file")
        if submission_file is not None:
            if not settings.DEBUG and not getattr(settings, "MEDIA_STORAGE_CONFIGURED", False):
                raise serializers.ValidationError({"submission_file": "Private file storage is not configured for production uploads."})
            validate_assessment_document(submission_file, "submission_file")

        school = get_user_school(user)
        if school is not None and (
            (assessment is not None and assessment.teacher.school_id != school.id)
            or (enrollment is not None and enrollment.student.school_id != school.id)
        ):
            raise serializers.ValidationError("You can only manage submissions within your institution.")

        if assessment is not None and enrollment is not None:
            assessment_school_id = assessment.teacher.school_id
            enrollment_school_id = enrollment.student.school_id
            if assessment_school_id != enrollment_school_id:
                raise serializers.ValidationError("The assessment and enrollment must belong to the same institution.")

        if role == UserRole.STUDENT:
            student = getattr(user, "student_profile", None)
            if student is None:
                raise serializers.ValidationError("Student profile not found.")
            if enrollment is not None and enrollment.student_id != student.id:
                raise serializers.ValidationError({"enrollment": "You can only use your own enrollment."})
            if assessment is not None and assessment.status != "PUBLISHED":
                raise serializers.ValidationError({"assessment": "Only published assessments accept submissions."})
            if assessment is not None and assessment.assessment_type == "EXAM":
                questions = list(assessment.questions.all())
                answers = attrs.get("answers")
                if not questions:
                    raise serializers.ValidationError({"assessment": "This examination has no questions."})
                if not isinstance(answers, dict):
                    raise serializers.ValidationError({"answers": "Provide an answer for every examination question."})
                expected_ids = {str(question.id) for question in questions}
                if set(answers) != expected_ids:
                    raise serializers.ValidationError({"answers": "Answers must match the questions in this examination exactly."})
                for question in questions:
                    answer = answers.get(str(question.id))
                    if question.question_type in {"MULTIPLE_CHOICE", "TRUE_FALSE"}:
                        if type(answer) is not int or answer < 0 or answer >= len(question.options):
                            raise serializers.ValidationError({"answers": f"Choose a valid option for question {question.sequence}."})
                    elif question.question_type in {"SHORT_ANSWER", "LONG_ANSWER", "FILE_UPLOAD"}:
                        if not isinstance(answer, str) or not answer.strip():
                            raise serializers.ValidationError({"answers": f"Enter a response for question {question.sequence}."})
                    else:
                        raise serializers.ValidationError({"answers": f"Unsupported response type for question {question.sequence}."})
                if any(question.question_type == "FILE_UPLOAD" for question in questions) and not (attrs.get("submission_file") or getattr(self.instance, "submission_file", None)):
                    raise serializers.ValidationError({"submission_file": "This examination includes a file-response question. Attach the learner's response document."})
            if assessment is not None and assessment.assessment_type == "QUIZ":
                answers = attrs.get("answers")
                questions = list(assessment.questions.all())
                if not questions:
                    raise serializers.ValidationError({"assessment": "This quiz has no questions yet."})
                if not isinstance(answers, dict):
                    raise serializers.ValidationError({"answers": "Select an answer for every quiz question."})
                expected_ids = {str(question.id) for question in questions}
                if set(answers) != expected_ids:
                    raise serializers.ValidationError({"answers": "Answers must be provided for every question in this quiz only."})
                for question in questions:
                    answer = answers.get(str(question.id))
                    if type(answer) is not int or answer < 0 or answer >= len(question.options):
                        raise serializers.ValidationError({"answers": f"Select a valid option for question {question.sequence}."})
            if assessment is not None and enrollment is not None:
                assessment_classroom_id = assessment.lesson_session.timetable_entry.classroom_id
                if enrollment.classroom_id != assessment_classroom_id:
                    raise serializers.ValidationError({"assessment": "You can only submit work for assessments assigned to your enrolled classroom."})

        return attrs

    def get_extra_kwargs(self):
        extra_kwargs = super().get_extra_kwargs()
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if get_user_role(user) == UserRole.STUDENT:
            extra_kwargs.update({"status": {"read_only": True}, "teacher_notes": {"read_only": True}})
        else:
            extra_kwargs.update({"answers": {"read_only": True}})
        return extra_kwargs

    class Meta:
        model = AssessmentSubmission
        fields = [
            "id", "assessment", "assessment_title", "assessment_topic", "subject_name", "classroom_name", "academic_year_name", "term_name", "assessment_type", "assessment_due_date", "assessment_status",
            "enrollment", "student_name", "admission_number", "submitted_at", "submission_text", "submission_file",
            "submission_url", "answers", "auto_score", "auto_graded", "status", "is_late", "teacher_notes", "submitted_by", "created_at", "updated_at",
        ]
        read_only_fields = [
            "submitted_by", "created_at", "updated_at", "is_late", "auto_score", "auto_graded", "assessment_title", "assessment_type",
            "assessment_due_date", "assessment_status", "assessment_topic", "subject_name", "classroom_name", "academic_year_name", "term_name",
        ]


class AssessmentQuestionScoreSerializer(serializers.ModelSerializer):
    question_prompt = serializers.CharField(source="question.prompt", read_only=True)
    question_sequence = serializers.IntegerField(source="question.sequence", read_only=True)
    question_points = serializers.DecimalField(source="question.points", max_digits=6, decimal_places=2, read_only=True)
    marked_by_name = serializers.CharField(source="marked_by.full_name", read_only=True)

    def validate(self, attrs):
        submission = attrs.get("submission", getattr(self.instance, "submission", None))
        question = attrs.get("question", getattr(self.instance, "question", None))
        score = attrs.get("score", getattr(self.instance, "score", None))
        request = self.context.get("request")
        user = getattr(request, "user", None)
        role = get_user_role(user)

        if submission is None or question is None:
            raise serializers.ValidationError("A submission and question are required.")
        if submission.assessment_id != question.assessment_id:
            raise serializers.ValidationError({"question": "This question does not belong to the submitted assessment."})
        if submission.assessment.assessment_type != "EXAM":
            raise serializers.ValidationError({"submission": "Question-level manual marking is currently for examinations."})
        if submission.status not in {"SUBMITTED", "GRADED"}:
            raise serializers.ValidationError({"submission": "Only submitted examination attempts can be marked."})
        if score is None or score < 0 or score > question.points:
            raise serializers.ValidationError({"score": f"The mark must be between 0 and {question.points}."})
        if submission.assessment.teacher.school_id != submission.enrollment.student.school_id:
            raise serializers.ValidationError({"submission": "The assessment and learner must belong to the same institution."})

        school = get_user_school(user)
        if school is not None and submission.enrollment.student.school_id != school.id:
            raise serializers.ValidationError({"submission": "You cannot mark work from another institution."})
        if role == UserRole.TEACHER:
            teacher = getattr(user, "teacher_profile", None)
            if teacher is None or submission.assessment.teacher_id != teacher.id:
                raise serializers.ValidationError({"submission": "You can only mark your own examinations."})
        if getattr(getattr(submission, "evaluation", None), "published", False):
            raise serializers.ValidationError({"submission": "Published results must be reopened before marks can be changed."})
        if self.instance is not None and (
            submission.id != self.instance.submission_id
            or question.id != self.instance.question_id
        ):
            raise serializers.ValidationError("A question score cannot be moved to another attempt or question.")
        return attrs

    class Meta:
        model = AssessmentQuestionScore
        fields = [
            "id", "submission", "question", "question_prompt", "question_sequence",
            "question_points", "score", "feedback", "marked_by", "marked_by_name",
            "marked_at", "created_at", "updated_at",
        ]
        read_only_fields = ["id", "marked_by", "marked_at", "created_at", "updated_at",
                            "question_prompt", "question_sequence", "question_points", "marked_by_name"]


class CriterionScoreSerializer(serializers.ModelSerializer):
    criterion_title = serializers.CharField(source="criterion.title", read_only=True)
    criterion_maximum_score = serializers.DecimalField(source="criterion.maximum_score", max_digits=6, decimal_places=2, read_only=True)
    def validate(self, attrs):
        evaluation = attrs.get("evaluation", getattr(self.instance, "evaluation", None))
        criterion = attrs.get("criterion", getattr(self.instance, "criterion", None))
        score = attrs.get("score", getattr(self.instance, "score", None))
        if evaluation is not None and criterion is not None:
            assessment = evaluation.submission.assessment
            rubric = getattr(assessment, "rubric", None)
            if rubric is None or criterion.rubric_id != rubric.id:
                raise serializers.ValidationError({"criterion": "The criterion must belong to the assessment rubric."})
        if score is not None and score < 0:
            raise serializers.ValidationError({"score": "Score cannot be negative."})
        if score is not None and criterion is not None and score > criterion.maximum_score:
            raise serializers.ValidationError({"score": "Score cannot exceed the criterion maximum."})
        request = self.context.get("request")
        user = getattr(request, "user", None)
        school = get_user_school(user)
        if school is not None and evaluation is not None and evaluation.submission.enrollment.student.school_id != school.id:
            raise serializers.ValidationError("You cannot score a submission from another institution.")
        return attrs

    class Meta:
        model = CriterionScore
        fields = ["id", "evaluation", "criterion", "criterion_title", "criterion_maximum_score", "score", "feedback", "created_at", "updated_at"]
        read_only_fields = ["created_at", "updated_at"]


class CompetencyEvaluationSerializer(serializers.ModelSerializer):
    competency_name = serializers.CharField(source="competency.name", read_only=True)

    def validate(self, attrs):
        evaluation = attrs.get("evaluation", getattr(self.instance, "evaluation", None))
        request = self.context.get("request")
        user = getattr(request, "user", None)
        school = get_user_school(user)
        competency = attrs.get("competency", getattr(self.instance, "competency", None))
        if evaluation is not None:
            student_school_id = evaluation.submission.enrollment.student.school_id
            if school is not None and student_school_id != school.id:
                raise serializers.ValidationError("You cannot evaluate a submission from another institution.")
            if competency is not None and competency.school_id != student_school_id:
                raise serializers.ValidationError({"competency": "The competency must belong to the learner's institution."})
        return attrs

    class Meta:
        model = CompetencyEvaluation
        fields = ["id", "evaluation", "competency", "competency_name", "level", "teacher_comment", "created_at", "updated_at"]
        read_only_fields = ["created_at", "updated_at"]


class AssessmentEvaluationSerializer(serializers.ModelSerializer):
    question_scores = AssessmentQuestionScoreSerializer(source="submission.question_scores", many=True, read_only=True)
    criterion_scores = CriterionScoreSerializer(many=True, read_only=True)
    competency_evaluations = CompetencyEvaluationSerializer(many=True, read_only=True)
    student_name = serializers.CharField(source="submission.enrollment.student.user.full_name", read_only=True)

    def validate(self, attrs):
        request = self.context.get("request")
        user = getattr(request, "user", None)
        role = get_user_role(user)
        submission = attrs.get("submission", getattr(self.instance, "submission", None))
        if submission is None:
            return attrs
        if self.instance is not None and submission != self.instance.submission:
            raise serializers.ValidationError({"submission": "An evaluation cannot be moved to another submission."})
        school = get_user_school(user)
        if school is not None and submission.enrollment.student.school_id != school.id:
            raise serializers.ValidationError({"submission": "You cannot evaluate a submission from another institution."})
        if role == UserRole.TEACHER:
            teacher = getattr(user, "teacher_profile", None)
            if teacher is not None and submission.assessment.teacher_id != teacher.id:
                raise serializers.ValidationError({"submission": "Teachers can only evaluate assessments assigned to them."})
        return attrs

    class Meta:
        model = AssessmentEvaluation
        fields = [
            "id", "submission", "student_name", "total_score", "percentage",
            "narrative_feedback", "published", "published_at", "criterion_scores", "question_scores",
            "competency_evaluations", "created_at", "updated_at",
        ]
        read_only_fields = ["total_score", "percentage", "published", "published_at", "created_at", "updated_at"]
