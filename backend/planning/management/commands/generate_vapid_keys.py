from base64 import urlsafe_b64encode

from django.core.management.base import BaseCommand
from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid


def encode_urlsafe(value):
    return urlsafe_b64encode(value).rstrip(b'=').decode('ascii')


class Command(BaseCommand):
    help = 'Génère une paire de clés VAPID à configurer dans .env.'

    def handle(self, *args, **options):
        vapid = Vapid()
        vapid.generate_keys()
        private_value = vapid.private_key.private_numbers().private_value.to_bytes(32, 'big')
        public_value = vapid.public_key.public_bytes(
            encoding=serialization.Encoding.X962,
            format=serialization.PublicFormat.UncompressedPoint,
        )

        self.stdout.write('VAPID_PUBLIC_KEY=' + encode_urlsafe(public_value))
        self.stdout.write('VAPID_PRIVATE_KEY=' + encode_urlsafe(private_value))
