from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import URLValidator
from django.db import models
from django.db.models import F, Q


SLOT_STEP_MINUTES = 15


def validate_timezone(value):
    try:
        ZoneInfo(value)
    except (ValueError, ZoneInfoNotFoundError):
        raise ValidationError('Le fuseau horaire doit être un nom IANA valide.')


def validate_slot_step(value):
    if value % SLOT_STEP_MINUTES:
        raise ValidationError('Cette valeur doit être un multiple de 15 minutes.')


class StudySlot(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='study_slots',
    )
    matiere = models.ForeignKey(
        'academics.Matiere',
        on_delete=models.PROTECT,
        related_name='study_slots',
    )
    weekday = models.PositiveSmallIntegerField()
    start_minute = models.PositiveSmallIntegerField(validators=[validate_slot_step])
    duration_minutes = models.PositiveSmallIntegerField(validators=[validate_slot_step])
    last_notified_date = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['weekday', 'start_minute']
        indexes = [
            models.Index(fields=['user', 'weekday'], name='planning_slot_user_day_idx'),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(weekday__gte=0) & Q(weekday__lte=6),
                name='planning_slot_weekday_range',
            ),
            models.CheckConstraint(
                condition=Q(start_minute__gte=0) & Q(start_minute__lte=1439),
                name='planning_slot_start_range',
            ),
            models.CheckConstraint(
                condition=Q(duration_minutes__gte=15),
                name='planning_slot_duration_min',
            ),
            models.CheckConstraint(
                condition=Q(start_minute__lte=1440 - F('duration_minutes')),
                name='planning_slot_ends_by_midnight',
            ),
        ]

    def __str__(self):
        return f'{self.matiere} — {self.weekday} à {self.start_minute}'


class ReminderSettings(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='reminder_settings',
    )
    enabled = models.BooleanField(default=False)
    minutes_before = models.PositiveSmallIntegerField(default=10)
    timezone = models.CharField(
        max_length=64,
        default='Africa/Abidjan',
        validators=[validate_timezone],
    )
    last_seen = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(minutes_before__in=[5, 10, 15, 30, 60]),
                name='planning_reminder_minutes_valid',
            ),
        ]

    def __str__(self):
        return f'Rappels de {self.user}'


class PushSubscription(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='push_subscriptions',
    )
    endpoint = models.URLField(
        max_length=500,
        unique=True,
        validators=[URLValidator(schemes=['https'])],
    )
    p256dh = models.CharField(max_length=255)
    auth = models.CharField(max_length=255)
    user_agent = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']

    def __str__(self):
        return f'Abonnement push de {self.user}'
