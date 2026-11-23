from django.db import models

# Create your models here.
import uuid

from django.core.validators import MinValueValidator
from django.db import models


class Filiere(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100, unique=True)
    cycle = models.CharField(max_length=20, default='Licence')
    level = models.PositiveSmallIntegerField(default=2)

    class Meta:
        ordering = ['name']
        verbose_name = 'filière'
        verbose_name_plural = 'filières'

    def __str__(self):
        return self.name


class Promo(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    label = models.CharField(max_length=50, unique=True)

    class Meta:
        ordering = ['label']
        verbose_name = 'promotion'
        verbose_name_plural = 'promotions'

    def __str__(self):
        return self.label


class Matiere(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=100)
    coefficient = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    filiere = models.ForeignKey(
        Filiere,
        on_delete=models.PROTECT,
        related_name='matieres',
    )
    promo = models.ForeignKey(
        Promo,
        on_delete=models.PROTECT,
        related_name='matieres',
    )

    class Meta:
        ordering = ['name']
        constraints = [
            models.UniqueConstraint(
                fields=['filiere', 'promo', 'name'],
                name='unique_matiere_per_filiere_promo',
            ),
            models.CheckConstraint(
                condition=models.Q(coefficient__gte=1),
                name='matiere_coefficient_min_1',
            ),
        ]
        verbose_name = 'matière'
        verbose_name_plural = 'matières'

    def __str__(self):
        return self.name
