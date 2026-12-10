import json

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from pywebpush import webpush


def validate_vapid_settings():
    missing_settings = [
        name
        for name in ('VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_ADMIN_EMAIL')
        if not getattr(settings, name, '')
    ]
    if missing_settings:
        raise ImproperlyConfigured(
            'Configurez les variables VAPID requises dans l’environnement.'
        )
    if not settings.VAPID_ADMIN_EMAIL.startswith('mailto:') or not settings.VAPID_ADMIN_EMAIL[7:]:
        raise ImproperlyConfigured('VAPID_ADMIN_EMAIL doit être au format mailto:adresse.')


def send_push(subscription, payload):
    validate_vapid_settings()
    return webpush(
        subscription_info={
            'endpoint': subscription.endpoint,
            'keys': {
                'p256dh': subscription.p256dh,
                'auth': subscription.auth,
            },
        },
        data=json.dumps(payload, ensure_ascii=False),
        vapid_private_key=settings.VAPID_PRIVATE_KEY,
        vapid_claims={'sub': settings.VAPID_ADMIN_EMAIL},
        timeout=10,
    )
