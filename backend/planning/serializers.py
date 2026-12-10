from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import URLValidator
from django.db import transaction
from rest_framework import serializers

from academics.models import Matiere

from .models import ReminderSettings, StudySlot, validate_timezone
from .services import validate_study_slot, validate_study_slot_for_write


class StudySlotSerializer(serializers.ModelSerializer):
    matiere = serializers.PrimaryKeyRelatedField(queryset=Matiere.objects.all())
    weekday = serializers.IntegerField(min_value=0, max_value=6)
    start_minute = serializers.IntegerField(min_value=0, max_value=1439)
    duration_minutes = serializers.IntegerField(min_value=15)

    class Meta:
        model = StudySlot
        fields = [
            'id',
            'matiere',
            'weekday',
            'start_minute',
            'duration_minutes',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

    def _effective_values(self, attrs):
        instance = self.instance
        return {
            'matiere': attrs.get('matiere', getattr(instance, 'matiere', None)),
            'weekday': attrs.get('weekday', getattr(instance, 'weekday', None)),
            'start_minute': attrs.get('start_minute', getattr(instance, 'start_minute', None)),
            'duration_minutes': attrs.get(
                'duration_minutes',
                getattr(instance, 'duration_minutes', None),
            ),
        }

    def _validate_business_rules(self, attrs, *, lock_user=False):
        values = self._effective_values(attrs)
        try:
            validator = validate_study_slot_for_write if lock_user else validate_study_slot
            validator(
                user=self.context['request'].user,
                matiere=values['matiere'],
                weekday=values['weekday'],
                start_minute=values['start_minute'],
                duration_minutes=values['duration_minutes'],
                exclude_slot_id=self.instance.pk if self.instance is not None else None,
            )
        except DjangoValidationError as exc:
            detail = exc.message_dict if hasattr(exc, 'message_dict') else exc.messages
            raise serializers.ValidationError(detail) from exc

    def validate(self, attrs):
        self._validate_business_rules(attrs)
        return attrs

    def create(self, validated_data):
        with transaction.atomic():
            self._validate_business_rules(validated_data, lock_user=True)
            return super().create(validated_data)

    def update(self, instance, validated_data):
        with transaction.atomic():
            self._validate_business_rules(validated_data, lock_user=True)
            return super().update(instance, validated_data)


class ReminderSettingsSerializer(serializers.ModelSerializer):
    minutes_before = serializers.ChoiceField(choices=[5, 10, 15, 30, 60])
    timezone = serializers.CharField(max_length=64, validators=[validate_timezone])

    class Meta:
        model = ReminderSettings
        fields = ['enabled', 'minutes_before', 'timezone']


class PushSubscriptionKeysSerializer(serializers.Serializer):
    p256dh = serializers.CharField(max_length=255)
    auth = serializers.CharField(max_length=255)


class PushSubscriptionInputSerializer(serializers.Serializer):
    endpoint = serializers.URLField(
        max_length=500,
        validators=[URLValidator(schemes=['https'])],
    )
    keys = PushSubscriptionKeysSerializer()


class PushEndpointSerializer(serializers.Serializer):
    endpoint = serializers.URLField(
        max_length=500,
        validators=[URLValidator(schemes=['https'])],
    )
