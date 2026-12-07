from django.db import models

from apps.enrollment.models import Enrollment
from apps.teachers.models import TeacherSubject
from core.models import BaseModel


class SubjectTeacherFeedback(BaseModel):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        PUBLISHED = "PUBLISHED", "Published"

    enrollment = models.ForeignKey(Enrollment, on_delete=models.CASCADE, related_name="subject_feedback")
    teacher_subject = models.ForeignKey(TeacherSubject, on_delete=models.PROTECT, related_name="learner_feedback")
    teacher = models.ForeignKey("teachers.Teacher", on_delete=models.PROTECT, related_name="subject_feedback")
    strengths = models.TextField(blank=True)
    areas_for_improvement = models.TextField(blank=True)
    recommendations = models.TextField(blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default="DRAFT")
    published_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "subject_teacher_feedback"
        ordering = ["teacher_subject__subject__display_order", "teacher_subject__subject__name"]
        constraints = [
            models.UniqueConstraint(fields=["enrollment", "teacher_subject"], name="unique_enrollment_subject_feedback")
        ]

    def __str__(self):
        return f"{self.enrollment.student} — {self.teacher_subject.subject.name}"
