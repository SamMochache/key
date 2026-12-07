from django.db import models

from core.models import BaseModel
from .assessment import Assessment
from .section import AssessmentSection


class AssessmentQuestionType(models.TextChoices):
    MULTIPLE_CHOICE = "MULTIPLE_CHOICE", "Multiple choice"
    TRUE_FALSE = "TRUE_FALSE", "True / false"
    SHORT_ANSWER = "SHORT_ANSWER", "Short answer"
    LONG_ANSWER = "LONG_ANSWER", "Long answer"
    FILE_UPLOAD = "FILE_UPLOAD", "File response"


class AssessmentQuestion(BaseModel):
    """A question in an assessment paper; supports objective and written responses."""

    assessment = models.ForeignKey(
        Assessment,
        on_delete=models.CASCADE,
        related_name="questions",
    )
    section = models.ForeignKey(
        AssessmentSection,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="questions",
    )
    prompt = models.TextField()
    question_type = models.CharField(
        max_length=20,
        choices=AssessmentQuestionType.choices,
        default=AssessmentQuestionType.MULTIPLE_CHOICE,
    )
    options = models.JSONField(default=list, blank=True)
    correct_option_index = models.PositiveSmallIntegerField(null=True, blank=True)
    expected_answer = models.TextField(blank=True)
    points = models.DecimalField(max_digits=6, decimal_places=2, default=1)
    sequence = models.PositiveSmallIntegerField()

    class Meta:
        db_table = "assessment_questions"
        ordering = ["sequence"]
        constraints = [
            models.UniqueConstraint(
                fields=["assessment", "sequence"],
                name="unique_assessment_question_sequence",
            )
        ]

    def __str__(self):
        return f"{self.assessment.title} · Question {self.sequence}"
