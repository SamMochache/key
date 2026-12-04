from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("assessments", "0006_rename_ai_report_h_report_i_6c0d6b_idx_ai_narrativ_report__a67581_idx_and_more"),
    ]

    operations = [
        migrations.AddField(
            model_name="assessment",
            name="assignment_file",
            field=models.FileField(
                blank=True,
                null=True,
                upload_to="assessments/assignments/",
            ),
        ),
    ]
