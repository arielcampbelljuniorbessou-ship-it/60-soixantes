from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.authentication import SessionAuthentication
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.viewsets import ModelViewSet

from .models import ReminderSettings, StudySlot
from .serializers import (
    PushEndpointSerializer,
    PushSubscriptionInputSerializer,
    ReminderSettingsSerializer,
    StudySlotSerializer,
)
from .services import register_push_subscription, remove_push_subscription
from .throttles import HeartbeatThrottle, PlanningWriteThrottle, PushSubscribeThrottle


class PlanningAPIView(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [IsAuthenticated]


class StudySlotViewSet(ModelViewSet):
    authentication_classes = [SessionAuthentication]
    permission_classes = [IsAuthenticated]
    serializer_class = StudySlotSerializer
    http_method_names = ['get', 'post', 'patch', 'delete', 'head', 'options']

    def get_queryset(self):
        return StudySlot.objects.filter(user=self.request.user).select_related('matiere')

    def get_throttles(self):
        if self.request.method in {'POST', 'PATCH', 'DELETE'}:
            return [PlanningWriteThrottle()]
        return []

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class ReminderSettingsView(PlanningAPIView):
    def get(self, request):
        instance = ReminderSettings.objects.filter(user=request.user).first()
        if instance is None:
            instance = ReminderSettings(user=request.user)
        return Response(ReminderSettingsSerializer(instance).data)

    def put(self, request):
        serializer = ReminderSettingsSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        with transaction.atomic():
            get_user_model()._default_manager.select_for_update().get(pk=request.user.pk)
            instance, _ = ReminderSettings.objects.get_or_create(user=request.user)
            for field, value in serializer.validated_data.items():
                setattr(instance, field, value)
            instance.save()

        return Response(ReminderSettingsSerializer(instance).data)


class PushPublicKeyView(PlanningAPIView):
    def get(self, request):
        public_key = getattr(settings, 'VAPID_PUBLIC_KEY', '')
        if not public_key:
            return Response(
                {'detail': 'Les notifications push ne sont pas configurées.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({'public_key': public_key})


class PushSubscribeView(PlanningAPIView):
    throttle_classes = [PushSubscribeThrottle]

    def post(self, request):
        serializer = PushSubscriptionInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        subscription = serializer.validated_data
        register_push_subscription(
            user=request.user,
            endpoint=subscription['endpoint'],
            p256dh=subscription['keys']['p256dh'],
            auth=subscription['keys']['auth'],
            user_agent=request.META.get('HTTP_USER_AGENT', ''),
        )
        return Response(
            {'detail': 'Abonnement aux notifications enregistré.'},
            status=status.HTTP_200_OK,
        )


class PushUnsubscribeView(PlanningAPIView):
    throttle_classes = [PushSubscribeThrottle]

    def post(self, request):
        serializer = PushEndpointSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        deleted_count = remove_push_subscription(
            user=request.user,
            endpoint=serializer.validated_data['endpoint'],
        )
        if not deleted_count:
            return Response(
                {'detail': 'Abonnement introuvable.'},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class HeartbeatView(PlanningAPIView):
    throttle_classes = [HeartbeatThrottle]

    def post(self, request):
        with transaction.atomic():
            get_user_model()._default_manager.select_for_update().get(pk=request.user.pk)
            settings_obj, _ = ReminderSettings.objects.get_or_create(user=request.user)
            settings_obj.last_seen = timezone.now()
            settings_obj.save(update_fields=['last_seen'])
        return Response(status=status.HTTP_204_NO_CONTENT)
