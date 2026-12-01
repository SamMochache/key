from django.db import migrations, models
import django.db.models.deletion


def assign_legacy_catalog_to_institutions(apps, schema_editor):
    """Split the formerly global academic catalog by its existing classroom use.

    Older installations had one shared catalog. Keep the original records with
    the first institution using them, clone the related catalog tree for every
    additional institution, and repoint that institution's classrooms. Catalog
    rows not yet used by a classroom are assigned to the oldest institution.
    """
    School = apps.get_model("schools", "School")
    Curriculum = apps.get_model("academics", "Curriculum")
    Programme = apps.get_model("academics", "Programme")
    CambridgeStage = apps.get_model("academics", "CambridgeStage")
    Subject = apps.get_model("academics", "Subject")
    StageSubject = apps.get_model("academics", "StageSubject")
    MontessoriLevel = apps.get_model("academics", "MontessoriLevel")
    Classroom = apps.get_model("academics", "Classroom")

    fallback_school = School.objects.order_by("created_at", "id").first()

    for curriculum in list(Curriculum.objects.filter(school__isnull=True)):
        school_ids = list(
            School.objects.filter(
                classrooms__cambridge_stage__programme__curriculum_id=curriculum.pk
            ).order_by("created_at", "id").values_list("id", flat=True).distinct()
        )
        if not school_ids and fallback_school:
            school_ids = [fallback_school.pk]
        if not school_ids:
            continue

        Curriculum.objects.filter(pk=curriculum.pk).update(school_id=school_ids[0])
        if len(school_ids) == 1:
            continue

        original_programmes = list(Programme.objects.filter(curriculum_id=curriculum.pk))
        original_subjects = list(Subject.objects.filter(curriculum_id=curriculum.pk))
        original_stages = list(
            CambridgeStage.objects.filter(programme__curriculum_id=curriculum.pk)
        )
        original_stage_subjects = list(
            StageSubject.objects.filter(cambridge_stage__programme__curriculum_id=curriculum.pk)
        )

        for school_id in school_ids[1:]:
            cloned_curriculum = Curriculum.objects.create(
                school_id=school_id,
                name=curriculum.name,
                description=curriculum.description,
                version=curriculum.version,
                is_active=curriculum.is_active,
            )
            programme_map = {}
            for programme in original_programmes:
                cloned = Programme.objects.create(
                    curriculum_id=cloned_curriculum.pk,
                    name=programme.name,
                    description=programme.description,
                    display_order=programme.display_order,
                    is_active=programme.is_active,
                )
                programme_map[programme.pk] = cloned.pk

            stage_map = {}
            for stage in original_stages:
                cloned = CambridgeStage.objects.create(
                    programme_id=programme_map[stage.programme_id],
                    name=stage.name,
                    stage_number=stage.stage_number,
                    display_order=stage.display_order,
                    is_active=stage.is_active,
                )
                stage_map[stage.pk] = cloned.pk

            subject_map = {}
            for subject in original_subjects:
                cloned = Subject.objects.create(
                    curriculum_id=cloned_curriculum.pk,
                    name=subject.name,
                    code=subject.code,
                    description=subject.description,
                    is_core=subject.is_core,
                    display_order=subject.display_order,
                    is_active=subject.is_active,
                )
                subject_map[subject.pk] = cloned.pk

            for stage_subject in original_stage_subjects:
                StageSubject.objects.create(
                    cambridge_stage_id=stage_map[stage_subject.cambridge_stage_id],
                    subject_id=subject_map[stage_subject.subject_id],
                    weekly_lessons=stage_subject.weekly_lessons,
                    is_core=stage_subject.is_core,
                    display_order=stage_subject.display_order,
                    is_active=stage_subject.is_active,
                )

            for old_stage_id, new_stage_id in stage_map.items():
                Classroom.objects.filter(
                    school_id=school_id,
                    cambridge_stage_id=old_stage_id,
                ).update(cambridge_stage_id=new_stage_id)

    for level in list(MontessoriLevel.objects.filter(school__isnull=True)):
        school_ids = list(
            School.objects.filter(classrooms__montessori_level_id=level.pk)
            .order_by("created_at", "id").values_list("id", flat=True).distinct()
        )
        if not school_ids and fallback_school:
            school_ids = [fallback_school.pk]
        if not school_ids:
            continue

        MontessoriLevel.objects.filter(pk=level.pk).update(school_id=school_ids[0])
        for school_id in school_ids[1:]:
            cloned_level = MontessoriLevel.objects.create(
                school_id=school_id,
                name=level.name,
                code=level.code,
                minimum_age=level.minimum_age,
                maximum_age=level.maximum_age,
                description=level.description,
                display_order=level.display_order,
                is_active=level.is_active,
            )
            Classroom.objects.filter(
                school_id=school_id,
                montessori_level_id=level.pk,
            ).update(montessori_level_id=cloned_level.pk)


class Migration(migrations.Migration):
    dependencies = [
        ("academics", "0006_classroomteacherassignment_indexes"),
    ]

    operations = [
        migrations.AddField(
            model_name="curriculum",
            name="school",
            field=models.ForeignKey(
                blank=True, null=True, on_delete=django.db.models.deletion.CASCADE,
                related_name="curricula", to="schools.school",
            ),
        ),
        migrations.AddField(
            model_name="montessorilevel",
            name="school",
            field=models.ForeignKey(
                blank=True, null=True, on_delete=django.db.models.deletion.CASCADE,
                related_name="montessori_levels", to="schools.school",
            ),
        ),
        migrations.AlterField(
            model_name="curriculum",
            name="name",
            field=models.CharField(max_length=100, verbose_name="Curriculum Name"),
        ),
        migrations.AlterField(
            model_name="montessorilevel",
            name="name",
            field=models.CharField(max_length=100, verbose_name="Level Name"),
        ),
        migrations.AlterField(
            model_name="montessorilevel",
            name="code",
            field=models.CharField(max_length=20, verbose_name="Level Code"),
        ),
        migrations.RemoveConstraint(
            model_name="montessorilevel",
            name="unique_montessori_display_order",
        ),
        migrations.RunPython(
            assign_legacy_catalog_to_institutions,
            migrations.RunPython.noop,
        ),
        migrations.AddConstraint(
            model_name="curriculum",
            constraint=models.UniqueConstraint(
                fields=("school", "name"),
                name="unique_curriculum_name_per_school",
            ),
        ),
        migrations.AddConstraint(
            model_name="montessorilevel",
            constraint=models.UniqueConstraint(
                fields=("school", "display_order"),
                name="unique_montessori_display_order_per_school",
            ),
        ),
        migrations.AddConstraint(
            model_name="montessorilevel",
            constraint=models.UniqueConstraint(
                fields=("school", "code"),
                name="unique_montessori_code_per_school",
            ),
        ),
        migrations.AddConstraint(
            model_name="montessorilevel",
            constraint=models.UniqueConstraint(
                fields=("school", "name"),
                name="unique_montessori_name_per_school",
            ),
        ),
    ]
