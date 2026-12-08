from django.db import migrations, models
from django.db.models import Q


class Migration(migrations.Migration):
    dependencies = [("academics", "0007_school_scoped_catalog")]

    operations = [
        migrations.AlterField(
            model_name="classroom",
            name="cambridge_stage",
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=models.PROTECT,
                related_name="classrooms",
                to="academics.cambridgestage",
            ),
        ),
        migrations.AddConstraint(
            model_name="classroom",
            constraint=models.CheckConstraint(
                condition=(
                    Q(cambridge_stage__isnull=False, montessori_level__isnull=True)
                    | Q(cambridge_stage__isnull=True, montessori_level__isnull=False)
                ),
                name="classroom_exactly_one_curriculum_level",
            ),
        ),
    ]
