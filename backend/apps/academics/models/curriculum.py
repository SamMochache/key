from django.db import models
from django.utils.translation import gettext_lazy as _

from core.models import BaseModel
from apps.schools.models import School


class Curriculum(BaseModel):
    """
    Represents an educational curriculum offered by the school.
    """

    school = models.ForeignKey(
        School,
        on_delete=models.CASCADE,
        related_name="curricula",
        null=True,
        blank=True,
    )

    name = models.CharField(
        _("Curriculum Name"),
        max_length=100,
    )

    description = models.TextField(
        _("Description"),
        blank=True,
    )

    version = models.CharField(
        _("Version"),
        max_length=50,
        blank=True,
    )

    is_active = models.BooleanField(
        default=True,
    )

    class Meta:
        db_table = "curricula"
        verbose_name = _("Curriculum")
        verbose_name_plural = _("Curricula")
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["school", "name"],
                name="unique_curriculum_name_per_school",
            )
        ]

    def __str__(self):
        if self.version:
            return f"{self.name} ({self.version})"
        return self.name