import uuid

import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("assessments", "0009_assessment_topic"),
    ]

    operations = [
        migrations.CreateModel(
            name="AssessmentSection",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("deleted_at", models.DateTimeField(blank=True, null=True)),
                ("is_deleted", models.BooleanField(default=False)),
                ("title", models.CharField(max_length=255)),
                ("instructions", models.TextField(blank=True)),
                ("sequence", models.PositiveSmallIntegerField()),
                ("assessment", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="sections", to="assessments.assessment")),
            ],
            options={
                "db_table": "assessment_sections",
                "ordering": ["sequence"],
            },
        ),
        migrations.AddConstraint(
            model_name="assessmentsection",
            constraint=models.UniqueConstraint(fields=("assessment", "sequence"), name="unique_assessment_section_sequence"),
        ),
        migrations.AddField(
            model_name="assessmentquestion",
            name="section",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="questions", to="assessments.assessmentsection"),
        ),
        migrations.AddField(
            model_name="assessmentquestion",
            name="question_type",
            field=models.CharField(choices=[("MULTIPLE_CHOICE", "Multiple choice"), ("TRUE_FALSE", "True / false"), ("SHORT_ANSWER", "Short answer"), ("LONG_ANSWER", "Long answer"), ("FILE_UPLOAD", "File response")], default="MULTIPLE_CHOICE", max_length=20),
        ),
        migrations.AddField(
            model_name="assessmentquestion",
            name="expected_answer",
            field=models.TextField(blank=True),
        ),
        migrations.AlterField(
            model_name="assessmentquestion",
            name="options",
            field=models.JSONField(blank=True, default=list),
        ),
        migrations.AlterField(
            model_name="assessmentquestion",
            name="correct_option_index",
            field=models.PositiveSmallIntegerField(blank=True, null=True),
        ),
    ]
