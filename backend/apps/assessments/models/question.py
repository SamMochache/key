from django.db import models

from core.models import BaseModel
from .assessment import Assessment


class AssessmentQuestion(BaseModel):
    """A multiple-choice question belonging to one assessment."""

    assessment = models.ForeignKey(
        Assessment,
        on_delete=models.CASCADE,
        related_name="questions",
    )
    prompt = models.TextField()
    options = models.JSONField(default=list)
    correct_option_index = models.PositiveSmallIntegerField()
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
