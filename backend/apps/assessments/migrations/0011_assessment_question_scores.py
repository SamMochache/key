import uuid

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("assessments", "0010_examination_paper_structure"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="AssessmentQuestionScore",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("deleted_at", models.DateTimeField(blank=True, null=True)),
                ("is_deleted", models.BooleanField(default=False)),
                ("score", models.DecimalField(decimal_places=2, max_digits=6)),
                ("feedback", models.TextField(blank=True)),
                ("marked_at", models.DateTimeField(auto_now=True)),
                ("marked_by", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="assessment_question_scores", to=settings.AUTH_USER_MODEL)),
                ("question", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="question_scores", to="assessments.assessmentquestion")),
                ("submission", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="question_scores", to="assessments.assessmentsubmission")),
            ],
            options={
                "db_table": "assessment_question_scores",
                "ordering": ["question__sequence"],
            },
        ),
        migrations.AddConstraint(
            model_name="assessmentquestionscore",
            constraint=models.UniqueConstraint(fields=("submission", "question"), name="unique_submission_question_score"),
        ),
    ]
