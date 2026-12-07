from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("assessments", "0008_assessment_questions_and_auto_grade")]

    operations = [
        migrations.AddField(
            model_name="assessment",
            name="topic",
            field=models.CharField(blank=True, max_length=255, verbose_name="Topic"),
        ),
    ]
