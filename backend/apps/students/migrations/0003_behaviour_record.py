import django.db.models.deletion
import django.utils.timezone
import uuid
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("students", "0002_student_photo"),
        ("schools", "0001_initial"),
        ("identity", "0001_initial"),
    ]

    operations = [
        migrations.CreateModel(
            name="BehaviourRecord",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("deleted_at", models.DateTimeField(blank=True, null=True)),
                ("is_deleted", models.BooleanField(default=False)),
                ("record_type", models.CharField(choices=[("POSITIVE", "Positive"), ("CONCERN", "Concern")], max_length=12)),
                ("category", models.CharField(choices=[("RESPECT", "Respect"), ("RESPONSIBILITY", "Responsibility"), ("PUNCTUALITY", "Punctuality"), ("TEAMWORK", "Teamwork"), ("LEADERSHIP", "Leadership"), ("BULLYING", "Bullying"), ("MISCONDUCT", "Misconduct"), ("SAFETY", "Safety"), ("OTHER", "Other")], default="OTHER", max_length=20)),
                ("title", models.CharField(max_length=160)),
                ("description", models.TextField(max_length=4000)),
                ("occurred_on", models.DateField(default=django.utils.timezone.localdate)),
                ("severity", models.CharField(choices=[("LOW", "Low"), ("MODERATE", "Moderate"), ("HIGH", "High")], default="LOW", max_length=10)),
                ("action_taken", models.TextField(blank=True, max_length=2000)),
                ("follow_up_status", models.CharField(choices=[("NOT_REQUIRED", "Not required"), ("PENDING", "Pending"), ("IN_PROGRESS", "In progress"), ("RESOLVED", "Resolved")], default="NOT_REQUIRED", max_length=16)),
                ("follow_up_date", models.DateField(blank=True, null=True)),
                ("recorded_by", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="recorded_behaviour", to="identity.user")),
                ("school", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="behaviour_records", to="schools.school")),
                ("student", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="behaviour_records", to="students.student")),
            ],
            options={
                "db_table": "student_behaviour_records",
                "ordering": ["-occurred_on", "-created_at"],
                "indexes": [
                    models.Index(fields=["school", "student", "occurred_on"], name="behaviour_student_date_idx"),
                    models.Index(fields=["school", "follow_up_status"], name="behaviour_followup_idx"),
                ],
            },
        ),
    ]
