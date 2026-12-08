from django.db import migrations, models
from django.db.models import Q


def preserve_existing_cambridge_classrooms(apps, schema_editor):
    Classroom = apps.get_model("academics", "Classroom")
    # Cambridge was required before this migration. Preserve that established
    # classification if any legacy row also has a Montessori level selected.
    Classroom.objects.filter(cambridge_stage__isnull=False).exclude(montessori_level__isnull=True).update(montessori_level=None)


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
        migrations.RunPython(preserve_existing_cambridge_classrooms, migrations.RunPython.noop),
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
