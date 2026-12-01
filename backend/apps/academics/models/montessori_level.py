from django.db import models
from django.utils.translation import gettext_lazy as _

from core.models import BaseModel
from apps.schools.models import School


class MontessoriLevel(BaseModel):
    """
    Represents a Montessori developmental level.
    """

    school = models.ForeignKey(
        School,
        on_delete=models.CASCADE,
        related_name="montessori_levels",
        null=True,
        blank=True,
    )

    name = models.CharField(
        _("Level Name"),
        max_length=100,
    )

    code = models.CharField(
        _("Level Code"),
        max_length=20,
    )

    minimum_age = models.DecimalField(
        _("Minimum Age"),
        max_digits=4,
        decimal_places=1,
        help_text=_("Minimum recommended age in years."),
    )

    maximum_age = models.DecimalField(
        _("Maximum Age"),
        max_digits=4,
        decimal_places=1,
        help_text=_("Maximum recommended age in years."),
    )

    description = models.TextField(
        _("Description"),
        blank=True,
    )

    display_order = models.PositiveSmallIntegerField(
        _("Display Order"),
        default=1,
    )

    is_active = models.BooleanField(
        default=True,
    )

    class Meta:
        db_table = "montessori_levels"
        verbose_name = _("Montessori Level")
        verbose_name_plural = _("Montessori Levels")
        ordering = ["display_order"]

        constraints = [
            models.UniqueConstraint(
                fields=["school", "display_order"],
                name="unique_montessori_display_order_per_school",
            ),
            models.UniqueConstraint(
                fields=["school", "code"],
                name="unique_montessori_code_per_school",
            ),
            models.UniqueConstraint(
                fields=["school", "name"],
                name="unique_montessori_name_per_school",
            )
        ]

    def __str__(self):
        return self.name