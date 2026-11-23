from django.db import models

# Create your models here.
import uuid

from django.core.exceptions import ValidationError
from django.db import models


class Note(models.Model):
    class Type(models.TextChoices):
        CC = 'CC', 'Contrôle continu'
        EXAMEN = 'EXAMEN', 'Examen'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    student = models.ForeignKey(
        'accounts.Student',
        on_delete=models.CASCADE,
        related_name='notes',
    )
    matiere = models.ForeignKey(
        'academics.Matiere',
        on_delete=models.PROTECT,
        related_name='notes',
    )
    type = models.CharField(max_length=6, choices=Type.choices)
    value = models.DecimalField(max_digits=5, decimal_places=2)
    scale = models.PositiveSmallIntegerField(
        choices=((10, 'Sur 10'), (20, 'Sur 20')),
        default=20,
    )

    class Meta:
        ordering = ['type', 'id']
        constraints = [
            models.UniqueConstraint(
                fields=['student', 'matiere'],
                condition=models.Q(type='EXAMEN'),
                name='unique_exam_per_student_matiere',
            )
        ]

    def clean(self):
        super().clean()
        if self.value is None:
            raise ValidationError({'value': 'La note est obligatoire.'})
        if self.type == self.Type.EXAMEN and self.pk is None:
            existing = Note.objects.filter(
                student=self.student,
                matiere=self.matiere,
                type=self.Type.EXAMEN,
            ).exists()
            if existing:
                raise ValidationError({'type': 'Une seule note d’examen est autorisée par matière.'})

        value = float(self.value)
        if self.type == self.Type.CC:
            if self.scale not in (10, 20):
                raise ValidationError({'scale': 'Une note CC doit être sur 10 ou sur 20.'})
            if not 0 <= value <= self.scale:
                raise ValidationError(
                    {'value': f'La note CC doit être comprise entre 0 et {self.scale}.'}
                )
        elif self.type == self.Type.EXAMEN:
            if self.scale != 20:
                raise ValidationError({'scale': 'Une note d’examen doit être sur 20.'})
            if not 0 <= value <= 20:
                raise ValidationError({'value': 'La note d’examen doit être comprise entre 0 et 20.'})

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)


class AverageSnapshot(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    student = models.ForeignKey(
        'accounts.Student',
        on_delete=models.CASCADE,
        related_name='average_snapshots',
    )
    average = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']
        indexes = [
            models.Index(fields=['student', 'created_at'], name='grade_snapshot_student_time'),
        ]
