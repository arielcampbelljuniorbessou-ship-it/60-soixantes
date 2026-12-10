from datetime import datetime, timedelta
from types import SimpleNamespace
from unittest.mock import patch
from zoneinfo import ZoneInfo

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase, override_settings
from django.utils import timezone
from pywebpush import WebPushException
from rest_framework.test import APIClient

from accounts.models import Student
from academics.models import Filiere, Matiere, Promo

from .models import PushSubscription, ReminderSettings, StudySlot
from .serializers import ReminderSettingsSerializer
from .services import send_due_reminders


class PlanningTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.filiere = Filiere.objects.create(name='Planning - Filière A')
        cls.promo = Promo.objects.create(label='Planning - Promo A')
        cls.matiere = Matiere.objects.create(
            name='Matière A',
            coefficient=1,
            filiere=cls.filiere,
            promo=cls.promo,
        )
        cls.other_filiere = Filiere.objects.create(name='Planning - Filière B')
        cls.other_promo = Promo.objects.create(label='Planning - Promo B')
        cls.other_matiere = Matiere.objects.create(
            name='Matière B',
            coefficient=1,
            filiere=cls.other_filiere,
            promo=cls.other_promo,
        )
        cls.student = Student.objects.create_user(
            email='planning-a@example.com',
            password='SafePassphrase!7',
            filiere=cls.filiere,
            promo=cls.promo,
        )
        cls.other_student = Student.objects.create_user(
            email='planning-b@example.com',
            password='SafePassphrase!7',
            filiere=cls.filiere,
            promo=cls.promo,
        )

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(user=self.student)

    def create_slot(self, *, user=None, weekday=0, start_minute=540, duration_minutes=60):
        return StudySlot.objects.create(
            user=user or self.student,
            matiere=self.matiere,
            weekday=weekday,
            start_minute=start_minute,
            duration_minutes=duration_minutes,
        )

    def test_database_constraints_reject_out_of_range_slots(self):
        invalid_slots = [
            {'weekday': 7, 'start_minute': 0, 'duration_minutes': 15},
            {'weekday': 0, 'start_minute': 1440, 'duration_minutes': 15},
            {'weekday': 0, 'start_minute': 1430, 'duration_minutes': 15},
            {'weekday': 0, 'start_minute': 0, 'duration_minutes': 10},
        ]

        for values in invalid_slots:
            with self.subTest(values=values):
                with self.assertRaises(IntegrityError):
                    with transaction.atomic():
                        StudySlot.objects.create(
                            user=self.student,
                            matiere=self.matiere,
                            **values,
                        )

    def test_model_validation_requires_quarter_hour_steps(self):
        for start_minute, duration_minutes in ((541, 60), (540, 20)):
            with self.subTest(start_minute=start_minute, duration_minutes=duration_minutes):
                slot = StudySlot(
                    user=self.student,
                    matiere=self.matiere,
                    weekday=0,
                    start_minute=start_minute,
                    duration_minutes=duration_minutes,
                )
                with self.assertRaises(DjangoValidationError):
                    slot.full_clean()

    def test_reminder_settings_reject_invalid_timezone_and_lead_time(self):
        invalid_timezone = ReminderSettingsSerializer(data={
            'enabled': True,
            'minutes_before': 10,
            'timezone': 'Not/A_Timezone',
        })
        invalid_lead_time = ReminderSettingsSerializer(data={
            'enabled': True,
            'minutes_before': 20,
            'timezone': 'Africa/Abidjan',
        })

        self.assertFalse(invalid_timezone.is_valid())
        self.assertIn('timezone', invalid_timezone.errors)
        self.assertFalse(invalid_lead_time.is_valid())
        self.assertIn('minutes_before', invalid_lead_time.errors)

    def test_create_rejects_overlapping_slots_and_foreign_subjects(self):
        first = self.client.post(
            '/api/planning/slots/',
            {
                'matiere': str(self.matiere.id),
                'weekday': 0,
                'start_minute': 540,
                'duration_minutes': 60,
            },
            format='json',
        )
        overlap = self.client.post(
            '/api/planning/slots/',
            {
                'matiere': str(self.matiere.id),
                'weekday': 0,
                'start_minute': 585,
                'duration_minutes': 30,
            },
            format='json',
        )
        foreign_subject = self.client.post(
            '/api/planning/slots/',
            {
                'matiere': str(self.other_matiere.id),
                'weekday': 1,
                'start_minute': 540,
                'duration_minutes': 60,
            },
            format='json',
        )

        self.assertEqual(first.status_code, 201)
        self.assertEqual(overlap.status_code, 400)
        self.assertIn('start_minute', overlap.data)
        self.assertEqual(foreign_subject.status_code, 400)
        self.assertIn('matiere', foreign_subject.data)
        self.assertEqual(StudySlot.objects.filter(user=self.student).count(), 1)

    def test_update_rejects_overlap_without_changing_the_existing_slot(self):
        self.create_slot(start_minute=540, duration_minutes=60)
        slot_to_update = self.create_slot(start_minute=660, duration_minutes=60)

        response = self.client.patch(
            f'/api/planning/slots/{slot_to_update.pk}/',
            {'start_minute': 585},
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        slot_to_update.refresh_from_db()
        self.assertEqual(slot_to_update.start_minute, 660)

    def test_student_cannot_read_update_or_delete_another_students_slot(self):
        slot = self.create_slot(user=self.other_student)
        url = f'/api/planning/slots/{slot.pk}/'

        read_response = self.client.get(url)
        update_response = self.client.patch(url, {'start_minute': 600}, format='json')
        delete_response = self.client.delete(url)

        self.assertEqual(read_response.status_code, 404)
        self.assertEqual(update_response.status_code, 404)
        self.assertEqual(delete_response.status_code, 404)
        self.assertTrue(StudySlot.objects.filter(pk=slot.pk).exists())

    def test_planning_endpoints_reject_unauthenticated_access(self):
        anonymous_client = APIClient()

        response = anonymous_client.get('/api/planning/slots/')

        self.assertEqual(response.status_code, 403)

    def test_slot_write_requires_csrf_with_session_authentication(self):
        csrf_client = APIClient(enforce_csrf_checks=True)
        self.assertTrue(csrf_client.login(
            email=self.student.email,
            password='SafePassphrase!7',
        ))

        response = csrf_client.post(
            '/api/planning/slots/',
            {
                'matiere': str(self.matiere.id),
                'weekday': 0,
                'start_minute': 540,
                'duration_minutes': 60,
            },
            format='json',
        )

        self.assertEqual(response.status_code, 403)
        self.assertFalse(StudySlot.objects.filter(user=self.student).exists())

    def test_push_subscription_replaces_oldest_at_user_limit(self):
        base_time = timezone.now()
        subscriptions = [
            PushSubscription.objects.create(
                user=self.student,
                endpoint=f'https://push.example.test/{index}',
                p256dh=f'p256dh-{index}',
                auth=f'auth-{index}',
            )
            for index in range(5)
        ]
        for index, subscription in enumerate(subscriptions):
            PushSubscription.objects.filter(pk=subscription.pk).update(
                created_at=base_time + timedelta(minutes=index),
            )

        response = self.client.post(
            '/api/planning/push/subscribe/',
            {
                'endpoint': 'https://push.example.test/new',
                'keys': {'p256dh': 'new-p256dh', 'auth': 'new-auth'},
            },
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(PushSubscription.objects.filter(pk=subscriptions[0].pk).exists())
        self.assertEqual(PushSubscription.objects.filter(user=self.student).count(), 5)
        self.assertTrue(
            PushSubscription.objects.filter(
                user=self.student,
                endpoint='https://push.example.test/new',
            ).exists()
        )

    def test_push_subscription_reassigns_an_existing_endpoint(self):
        endpoint = 'https://push.example.test/shared'
        PushSubscription.objects.create(
            user=self.other_student,
            endpoint=endpoint,
            p256dh='old-p256dh',
            auth='old-auth',
        )

        response = self.client.post(
            '/api/planning/push/subscribe/',
            {
                'endpoint': endpoint,
                'keys': {'p256dh': 'new-p256dh', 'auth': 'new-auth'},
            },
            format='json',
        )

        self.assertEqual(response.status_code, 200)
        subscription = PushSubscription.objects.get(endpoint=endpoint)
        self.assertEqual(subscription.user_id, self.student.pk)
        self.assertEqual(subscription.p256dh, 'new-p256dh')

    def test_student_cannot_unsubscribe_another_students_endpoint(self):
        endpoint = 'https://push.example.test/other-student'
        subscription = PushSubscription.objects.create(
            user=self.other_student,
            endpoint=endpoint,
            p256dh='p256dh',
            auth='auth',
        )

        response = self.client.post(
            '/api/planning/push/unsubscribe/',
            {'endpoint': endpoint},
            format='json',
        )

        self.assertEqual(response.status_code, 404)
        self.assertTrue(PushSubscription.objects.filter(pk=subscription.pk).exists())

    def test_reminder_is_sent_once_inside_the_notification_window(self):
        ReminderSettings.objects.create(
            user=self.student,
            enabled=True,
            minutes_before=10,
            timezone='Africa/Abidjan',
        )
        subscription = PushSubscription.objects.create(
            user=self.student,
            endpoint='https://push.example.test/reminder',
            p256dh='p256dh',
            auth='auth',
        )
        slot = self.create_slot(start_minute=600)
        now = datetime(2026, 12, 7, 9, 55, tzinfo=ZoneInfo('Africa/Abidjan'))

        with override_settings(
            VAPID_PUBLIC_KEY='public',
            VAPID_PRIVATE_KEY='private',
            VAPID_ADMIN_EMAIL='mailto:admin@example.test',
        ):
            with patch('planning.services.timezone.now', return_value=now):
                with patch('planning.services.send_push') as send_push:
                    first_run = send_due_reminders()
                    second_run = send_due_reminders()

        self.assertEqual(first_run, 1)
        self.assertEqual(second_run, 0)
        self.assertEqual(send_push.call_count, 1)
        payload = send_push.call_args.args[1]
        self.assertEqual(payload, {
            'title': 'Heure d’étude',
            'body': 'Matière A dans 5 min (10:00–11:00)',
            'url': '/planning',
            'tag': f'slot-{slot.pk}-2026-12-07',
        })
        slot.refresh_from_db()
        self.assertEqual(slot.last_notified_date.isoformat(), '2026-12-07')
        self.assertTrue(PushSubscription.objects.filter(pk=subscription.pk).exists())

    def test_reminders_are_skipped_outside_window_and_for_recently_seen_users(self):
        now = datetime(
            2026,
            12,
            7,
            9,
            49,
            tzinfo=ZoneInfo('Africa/Abidjan'),
        )
        ReminderSettings.objects.create(
            user=self.student,
            enabled=True,
            minutes_before=10,
            timezone='Africa/Abidjan',
            last_seen=now - timedelta(seconds=45),
        )
        ReminderSettings.objects.create(
            user=self.other_student,
            enabled=True,
            minutes_before=10,
            timezone='Africa/Abidjan',
        )
        PushSubscription.objects.create(
            user=self.student,
            endpoint='https://push.example.test/active',
            p256dh='active',
            auth='active',
        )
        PushSubscription.objects.create(
            user=self.other_student,
            endpoint='https://push.example.test/outside',
            p256dh='outside',
            auth='outside',
        )
        active_slot = self.create_slot(user=self.student, start_minute=600)
        outside_slot = self.create_slot(
            user=self.other_student,
            start_minute=600,
        )
        with override_settings(
            VAPID_PUBLIC_KEY='public',
            VAPID_PRIVATE_KEY='private',
            VAPID_ADMIN_EMAIL='mailto:admin@example.test',
        ):
            with patch('planning.services.timezone.now', return_value=now):
                with patch('planning.services.send_push') as send_push:
                    sent_count = send_due_reminders()

        self.assertEqual(sent_count, 0)
        send_push.assert_not_called()
        active_slot.refresh_from_db()
        outside_slot.refresh_from_db()
        self.assertIsNone(active_slot.last_notified_date)
        self.assertIsNone(outside_slot.last_notified_date)

    def test_week_and_midnight_boundary_uses_the_next_local_occurrence(self):
        ReminderSettings.objects.create(
            user=self.student,
            enabled=True,
            minutes_before=30,
            timezone='Africa/Abidjan',
        )
        PushSubscription.objects.create(
            user=self.student,
            endpoint='https://push.example.test/monday',
            p256dh='p256dh',
            auth='auth',
        )
        slot = self.create_slot(weekday=0, start_minute=15, duration_minutes=15)
        now = datetime(2026, 12, 6, 23, 55, tzinfo=ZoneInfo('Africa/Abidjan'))

        with override_settings(
            VAPID_PUBLIC_KEY='public',
            VAPID_PRIVATE_KEY='private',
            VAPID_ADMIN_EMAIL='mailto:admin@example.test',
        ):
            with patch('planning.services.timezone.now', return_value=now):
                with patch('planning.services.send_push') as send_push:
                    sent_count = send_due_reminders()

        self.assertEqual(sent_count, 1)
        self.assertEqual(
            send_push.call_args.args[1]['body'],
            'Matière A dans 20 min (00:15–00:30)',
        )
        slot.refresh_from_db()
        self.assertEqual(slot.last_notified_date.isoformat(), '2026-12-07')

    def test_gone_push_subscriptions_are_deleted(self):
        now = datetime(2026, 12, 7, 9, 55, tzinfo=ZoneInfo('Africa/Abidjan'))
        subscriptions = []
        for index, student in enumerate((self.student, self.other_student)):
            ReminderSettings.objects.create(
                user=student,
                enabled=True,
                minutes_before=10,
                timezone='Africa/Abidjan',
            )
            subscriptions.append(PushSubscription.objects.create(
                user=student,
                endpoint=f'https://push.example.test/gone-{index}',
                p256dh='p256dh',
                auth='auth',
            ))
            self.create_slot(user=student, start_minute=600)

        responses = [
            WebPushException('Gone', response=SimpleNamespace(status_code=410)),
            WebPushException('Not Found', response=SimpleNamespace(status_code=404)),
        ]
        with override_settings(
            VAPID_PUBLIC_KEY='public',
            VAPID_PRIVATE_KEY='private',
            VAPID_ADMIN_EMAIL='mailto:admin@example.test',
        ):
            with patch('planning.services.timezone.now', return_value=now):
                with patch('planning.services.send_push', side_effect=responses):
                    sent_count = send_due_reminders()

        self.assertEqual(sent_count, 0)
        self.assertFalse(
            PushSubscription.objects.filter(pk__in=[item.pk for item in subscriptions]).exists()
        )
