import uuid

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("assessments", "0011_assessment_question_scores"),
        ("enrollment", "0001_initial"),
        ("teachers", "0001_initial"),
    ]

    operations = [
        migrations.CreateModel(
            name="SubjectTeacherFeedback",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("deleted_at", models.DateTimeField(blank=True, null=True)),
                ("is_deleted", models.BooleanField(default=False)),
                ("strengths", models.TextField(blank=True)),
                ("areas_for_improvement", models.TextField(blank=True)),
                ("recommendations", models.TextField(blank=True)),
                ("status", models.CharField(choices=[("DRAFT", "Draft"), ("PUBLISHED", "Published")], default="DRAFT", max_length=12)),
                ("published_at", models.DateTimeField(blank=True, null=True)),
                ("enrollment", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="subject_feedback", to="enrollment.enrollment")),
                ("teacher", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="subject_feedback", to="teachers.teacher")),
                ("teacher_subject", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="learner_feedback", to="teachers.teachersubject")),
            ],
            options={"db_table": "subject_teacher_feedback", "ordering": ["teacher_subject__subject__display_order", "teacher_subject__subject__name"]},
        ),
        migrations.AddConstraint(
            model_name="subjectteacherfeedback",
            constraint=models.UniqueConstraint(fields=("enrollment", "teacher_subject"), name="unique_enrollment_subject_feedback"),
        ),
    ]
