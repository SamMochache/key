from django.db import models

from core.models import BaseModel
from .assessment import Assessment


class AssessmentSection(BaseModel):
    """Ordered section within an examination or quiz paper."""

    assessment = models.ForeignKey(
        Assessment,
        on_delete=models.CASCADE,
        related_name="sections",
    )
    title = models.CharField(max_length=255)
    instructions = models.TextField(blank=True)
    sequence = models.PositiveSmallIntegerField()

    class Meta:
        db_table = "assessment_sections"
        ordering = ["sequence"]
        constraints = [
            models.UniqueConstraint(
                fields=["assessment", "sequence"],
                name="unique_assessment_section_sequence",
            )
        ]

    def __str__(self):
        return f"{self.assessment.title} · {self.title}"
