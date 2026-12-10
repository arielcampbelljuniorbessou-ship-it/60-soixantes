from django.core.exceptions import ImproperlyConfigured
from django.core.management.base import BaseCommand, CommandError

from planning.services import send_due_reminders


class Command(BaseCommand):
    help = 'Envoie les rappels d’étude dont la fenêtre de notification est ouverte.'

    def handle(self, *args, **options):
        try:
            sent_count = send_due_reminders()
        except ImproperlyConfigured as exc:
            raise CommandError(str(exc)) from exc

        self.stdout.write(self.style.SUCCESS(
            f'{sent_count} notification(s) envoyée(s).'
        ))
