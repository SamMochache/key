from django.db import models
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.identity.models import User
from apps.schools.models import School
from core.models import BaseModel


class BehaviourRecord(BaseModel):
    """A confidential, institution-scoped observation about a learner."""

    class RecordType(models.TextChoices):
        POSITIVE = "POSITIVE", _("Positive")
        CONCERN = "CONCERN", _("Concern")

    class Category(models.TextChoices):
        RESPECT = "RESPECT", _("Respect")
        RESPONSIBILITY = "RESPONSIBILITY", _("Responsibility")
        PUNCTUALITY = "PUNCTUALITY", _("Punctuality")
        TEAMWORK = "TEAMWORK", _("Teamwork")
        LEADERSHIP = "LEADERSHIP", _("Leadership")
        BULLYING = "BULLYING", _("Bullying")
        MISCONDUCT = "MISCONDUCT", _("Misconduct")
        SAFETY = "SAFETY", _("Safety")
        OTHER = "OTHER", _("Other")

    class Severity(models.TextChoices):
        LOW = "LOW", _("Low")
        MODERATE = "MODERATE", _("Moderate")
        HIGH = "HIGH", _("High")

    class FollowUpStatus(models.TextChoices):
        NOT_REQUIRED = "NOT_REQUIRED", _("Not required")
        PENDING = "PENDING", _("Pending")
        IN_PROGRESS = "IN_PROGRESS", _("In progress")
        RESOLVED = "RESOLVED", _("Resolved")

    school = models.ForeignKey(School, on_delete=models.PROTECT, related_name="behaviour_records")
    student = models.ForeignKey("students.Student", on_delete=models.PROTECT, related_name="behaviour_records")
    recorded_by = models.ForeignKey(User, on_delete=models.PROTECT, related_name="recorded_behaviour")
    record_type = models.CharField(max_length=12, choices=RecordType.choices)
    category = models.CharField(max_length=20, choices=Category.choices, default=Category.OTHER)
    title = models.CharField(max_length=160)
    description = models.TextField(max_length=4000)
    occurred_on = models.DateField(default=timezone.localdate)
    severity = models.CharField(max_length=10, choices=Severity.choices, default=Severity.LOW)
    action_taken = models.TextField(blank=True, max_length=2000)
    follow_up_status = models.CharField(max_length=16, choices=FollowUpStatus.choices, default=FollowUpStatus.NOT_REQUIRED)
    follow_up_date = models.DateField(null=True, blank=True)

    class Meta:
        db_table = "student_behaviour_records"
        ordering = ["-occurred_on", "-created_at"]
        indexes = [
            models.Index(fields=["school", "student", "occurred_on"], name="behaviour_student_date_idx"),
            models.Index(fields=["school", "follow_up_status"], name="behaviour_followup_idx"),
        ]

    def __str__(self):
        return f"{self.student} — {self.title}"
