from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("platform_admin", "0002_auditlog_request_context"),
    ]

    operations = [
        migrations.AlterField(
            model_name="auditlog",
            name="user_agent",
            field=models.CharField(blank=True, default="", max_length=512),
        ),
    ]
