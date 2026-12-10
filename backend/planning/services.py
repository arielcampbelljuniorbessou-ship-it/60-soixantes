import logging
import math
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import F, Prefetch
from django.utils import timezone
from pywebpush import WebPushException

from .models import PushSubscription, ReminderSettings, SLOT_STEP_MINUTES, StudySlot
from .push import send_push, validate_vapid_settings


logger = logging.getLogger(__name__)


def validate_study_slot(
    *,
    user,
    matiere,
    weekday,
    start_minute,
    duration_minutes,
    exclude_slot_id=None,
    lock_user=False,
):
    errors = {}
    values = {
        'weekday': weekday,
        'start_minute': start_minute,
        'duration_minutes': duration_minutes,
    }

    for field, value in values.items():
        if isinstance(value, bool) or not isinstance(value, int):
            errors[field] = 'Cette valeur doit être un nombre entier.'

    if not isinstance(weekday, bool) and isinstance(weekday, int) and not 0 <= weekday <= 6:
        errors['weekday'] = 'Le jour doit être compris entre lundi (0) et dimanche (6).'
    if not isinstance(start_minute, bool) and isinstance(start_minute, int):
        if not 0 <= start_minute <= 1439:
            errors['start_minute'] = 'L’heure de début doit être comprise entre 0 et 1439 minutes.'
        elif start_minute % SLOT_STEP_MINUTES:
            errors['start_minute'] = 'L’heure de début doit être un multiple de 15 minutes.'
    if not isinstance(duration_minutes, bool) and isinstance(duration_minutes, int):
        if duration_minutes < SLOT_STEP_MINUTES:
            errors['duration_minutes'] = 'La durée doit être d’au moins 15 minutes.'
        elif duration_minutes % SLOT_STEP_MINUTES:
            errors['duration_minutes'] = 'La durée doit être un multiple de 15 minutes.'

    if matiere is None:
        errors['matiere'] = 'Sélectionnez une matière.'
    elif (
        matiere.filiere_id != user.filiere_id
        or matiere.promo_id != user.promo_id
    ):
        errors['matiere'] = 'Cette matière n’appartient pas à votre espace.'

    valid_time_values = (
        not any(field in errors for field in ('weekday', 'start_minute', 'duration_minutes'))
    )
    if valid_time_values and start_minute + duration_minutes > 1440:
        errors['duration_minutes'] = 'Le créneau doit se terminer avant ou à 24:00.'

    if errors:
        raise ValidationError(errors)

    if lock_user:
        get_user_model()._default_manager.select_for_update().get(pk=user.pk)

    overlapping_slots = StudySlot.objects.filter(
        user=user,
        weekday=weekday,
        start_minute__lt=start_minute + duration_minutes,
    ).annotate(
        _end_minute=F('start_minute') + F('duration_minutes'),
    ).filter(
        _end_minute__gt=start_minute,
    )
    if exclude_slot_id is not None:
        overlapping_slots = overlapping_slots.exclude(pk=exclude_slot_id)

    if overlapping_slots.exists():
        raise ValidationError({
            'start_minute': 'Ce créneau chevauche un autre créneau de la même journée.',
        })


@transaction.atomic
def validate_study_slot_for_write(
    *,
    user,
    matiere,
    weekday,
    start_minute,
    duration_minutes,
    exclude_slot_id=None,
):
    validate_study_slot(
        user=user,
        matiere=matiere,
        weekday=weekday,
        start_minute=start_minute,
        duration_minutes=duration_minutes,
        exclude_slot_id=exclude_slot_id,
        lock_user=True,
    )


def _make_room_for_subscription(user):
    subscription_limit = settings.MAX_PUSH_SUBSCRIPTIONS_PER_USER
    excess_count = PushSubscription.objects.filter(user=user).count() - subscription_limit + 1
    if excess_count > 0:
        oldest_ids = list(
            PushSubscription.objects.filter(user=user)
            .order_by('created_at', 'pk')
            .values_list('pk', flat=True)[:excess_count]
        )
        PushSubscription.objects.filter(pk__in=oldest_ids).delete()


def register_push_subscription(*, user, endpoint, p256dh, auth, user_agent):
    User = get_user_model()
    with transaction.atomic():
        User._default_manager.select_for_update().get(pk=user.pk)
        subscription = (
            PushSubscription.objects.select_for_update()
            .filter(endpoint=endpoint)
            .first()
        )

        if subscription is not None:
            if subscription.user_id != user.pk:
                _make_room_for_subscription(user)
            subscription.user = user
            subscription.p256dh = p256dh
            subscription.auth = auth
            subscription.user_agent = user_agent
            subscription.save(update_fields=['user', 'p256dh', 'auth', 'user_agent'])
            return subscription

        _make_room_for_subscription(user)
        try:
            with transaction.atomic():
                return PushSubscription.objects.create(
                    user=user,
                    endpoint=endpoint,
                    p256dh=p256dh,
                    auth=auth,
                    user_agent=user_agent,
                )
        except IntegrityError:
            subscription = PushSubscription.objects.select_for_update().get(endpoint=endpoint)
            if subscription.user_id != user.pk:
                _make_room_for_subscription(user)
            subscription.user = user
            subscription.p256dh = p256dh
            subscription.auth = auth
            subscription.user_agent = user_agent
            subscription.save(update_fields=['user', 'p256dh', 'auth', 'user_agent'])
            return subscription


def remove_push_subscription(*, user, endpoint):
    return PushSubscription.objects.filter(user=user, endpoint=endpoint).delete()[0]


def _next_start(slot, local_now, user_timezone):
    days_until = (slot.weekday - local_now.weekday()) % 7
    occurrence_date = local_now.date() + timedelta(days=days_until)
    start = datetime.combine(
        occurrence_date,
        time(hour=slot.start_minute // 60, minute=slot.start_minute % 60),
        tzinfo=user_timezone,
    )
    if start <= local_now:
        occurrence_date += timedelta(days=7)
        start = datetime.combine(
            occurrence_date,
            time(hour=slot.start_minute // 60, minute=slot.start_minute % 60),
            tzinfo=user_timezone,
        )
    return occurrence_date, start


def _slot_notification(slot, occurrence_date, start, local_now):
    end_minute = slot.start_minute + slot.duration_minutes
    end_label = (
        '24:00'
        if end_minute == 1440
        else f'{end_minute // 60:02d}:{end_minute % 60:02d}'
    )
    minutes_until = math.ceil((start - local_now).total_seconds() / 60)
    return {
        'title': 'Heure d’étude',
        'body': (
            f'{slot.matiere.name} dans {minutes_until} min '
            f'({start:%H:%M}–{end_label})'
        ),
        'url': '/planning',
        'tag': f'slot-{slot.pk}-{occurrence_date.isoformat()}',
    }


def _send_to_subscriptions(subscriptions, payload):
    sent_count = 0
    for subscription in subscriptions:
        try:
            send_push(subscription, payload)
            sent_count += 1
        except WebPushException as exc:
            response = getattr(exc, 'response', None)
            status_code = getattr(response, 'status_code', None)
            if status_code in (404, 410):
                PushSubscription.objects.filter(pk=subscription.pk).delete()
            else:
                logger.warning(
                    'Échec Web Push pour l’abonnement %s (HTTP %s).',
                    subscription.pk,
                    status_code or 'inconnu',
                )
        except Exception as exc:
            logger.error(
                'Échec Web Push pour l’abonnement %s (erreur %s).',
                subscription.pk,
                type(exc).__name__,
            )
    return sent_count


def send_due_reminders():
    now = timezone.now()
    reminder_settings = (
        ReminderSettings.objects.filter(
            enabled=True,
            user__push_subscriptions__isnull=False,
        )
        .select_related('user')
        .distinct()
        .prefetch_related(
            'user__push_subscriptions',
            Prefetch(
                'user__study_slots',
                queryset=StudySlot.objects.select_related('matiere'),
            ),
        )
    )
    vapid_settings_checked = False
    sent_count = 0

    for reminder in reminder_settings:
        if (
            reminder.last_seen is not None
            and now - reminder.last_seen
            < timedelta(seconds=settings.REMINDER_ACTIVE_WINDOW_SECONDS)
        ):
            continue

        try:
            user_timezone = ZoneInfo(reminder.timezone)
        except (ValueError, ZoneInfoNotFoundError):
            logger.error(
                'Fuseau horaire invalide pour les rappels de l’utilisateur %s.',
                reminder.user_id,
            )
            continue

        local_now = now.astimezone(user_timezone)
        subscriptions = list(reminder.user.push_subscriptions.all())
        for slot in reminder.user.study_slots.all():
            occurrence_date, start = _next_start(slot, local_now, user_timezone)
            notification_window = start - timedelta(minutes=reminder.minutes_before)
            if not notification_window <= local_now < start:
                continue

            if not vapid_settings_checked:
                validate_vapid_settings()
                vapid_settings_checked = True

            reserved = (
                StudySlot.objects.filter(pk=slot.pk)
                .exclude(last_notified_date=occurrence_date)
                .update(last_notified_date=occurrence_date)
            )
            if reserved != 1:
                continue

            payload = _slot_notification(slot, occurrence_date, start, local_now)
            sent_count += _send_to_subscriptions(subscriptions, payload)

    return sent_count
