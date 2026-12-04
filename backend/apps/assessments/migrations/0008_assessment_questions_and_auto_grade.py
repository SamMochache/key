import uuid

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("assessments", "0007_assessment_assignment_file"),
    ]

    operations = [
        migrations.CreateModel(
            name="AssessmentQuestion",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("deleted_at", models.DateTimeField(blank=True, null=True)),
                ("is_deleted", models.BooleanField(default=False)),
                ("prompt", models.TextField()),
                ("options", models.JSONField(default=list)),
                ("correct_option_index", models.PositiveSmallIntegerField()),
                ("points", models.DecimalField(decimal_places=2, default=1, max_digits=6)),
                ("sequence", models.PositiveSmallIntegerField()),
                ("assessment", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="questions", to="assessments.assessment")),
            ],
            options={
                "db_table": "assessment_questions",
                "ordering": ["sequence"],
            },
        ),
        migrations.AddConstraint(
            model_name="assessmentquestion",
            constraint=models.UniqueConstraint(fields=("assessment", "sequence"), name="unique_assessment_question_sequence"),
        ),
        migrations.AddField(
            model_name="assessmentsubmission",
            name="answers",
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name="assessmentsubmission",
            name="auto_score",
            field=models.DecimalField(blank=True, decimal_places=2, max_digits=6, null=True),
        ),
        migrations.AddField(
            model_name="assessmentsubmission",
            name="auto_graded",
            field=models.BooleanField(default=False),
        ),
    ]
