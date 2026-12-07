from django.conf import settings
from django.db import models

from core.models import BaseModel
from .question import AssessmentQuestion
from .submission import AssessmentSubmission


class AssessmentQuestionScore(BaseModel):
    """Teacher-awarded mark and feedback for one question in one learner attempt."""

    submission = models.ForeignKey(
        AssessmentSubmission,
        on_delete=models.CASCADE,
        related_name="question_scores",
    )
    question = models.ForeignKey(
        AssessmentQuestion,
        on_delete=models.PROTECT,
        related_name="question_scores",
    )
    score = models.DecimalField(max_digits=6, decimal_places=2)
    feedback = models.TextField(blank=True)
    marked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="assessment_question_scores",
    )
    marked_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "assessment_question_scores"
        constraints = [
            models.UniqueConstraint(
                fields=["submission", "question"],
                name="unique_submission_question_score",
            )
        ]
        ordering = ["question__sequence"]

    def __str__(self):
        return f"{self.submission} · Q{self.question.sequence}: {self.score}"
