from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    HeartbeatView,
    PushPublicKeyView,
    PushSubscribeView,
    PushUnsubscribeView,
    ReminderSettingsView,
    StudySlotViewSet,
)


router = DefaultRouter()
router.register('slots', StudySlotViewSet, basename='study-slot')

urlpatterns = [
    path('', include(router.urls)),
    path('reminder-settings/', ReminderSettingsView.as_view(), name='reminder-settings'),
    path('push/public-key/', PushPublicKeyView.as_view(), name='push-public-key'),
    path('push/subscribe/', PushSubscribeView.as_view(), name='push-subscribe'),
    path('push/unsubscribe/', PushUnsubscribeView.as_view(), name='push-unsubscribe'),
    path('heartbeat/', HeartbeatView.as_view(), name='heartbeat'),
]
