from rest_framework import serializers

from .models import Note


class NoteSerializer(serializers.ModelSerializer):
    class Meta:
        model = Note
        fields = ['id', 'matiere', 'type', 'value', 'scale']
        read_only_fields = ['id']

    def validate(self, attrs):
        request = self.context['request']
        matiere = attrs.get('matiere', getattr(self.instance, 'matiere', None))
        note_type = attrs.get('type', getattr(self.instance, 'type', None))
        scale = attrs.get('scale', getattr(self.instance, 'scale', None))
        value = attrs.get('value', getattr(self.instance, 'value', None))

        if matiere is None or matiere.filiere_id != request.user.filiere_id or matiere.promo_id != request.user.promo_id:
            raise serializers.ValidationError({'matiere': 'Cette matière n’appartient pas à votre espace.'})

        if note_type == Note.Type.CC:
            if scale not in (10, 20):
                raise serializers.ValidationError({'scale': 'Une note CC doit être sur 10 ou sur 20.'})
            if value is None or value < 0 or value > scale:
                raise serializers.ValidationError({'value': f'La note CC doit être comprise entre 0 et {scale}.'})
        elif note_type == Note.Type.EXAMEN:
            if scale != 20:
                raise serializers.ValidationError({'scale': 'Une note d’examen doit être sur 20.'})
            if value is None or value < 0 or value > 20:
                raise serializers.ValidationError({'value': 'La note d’examen doit être comprise entre 0 et 20.'})

            existing_exams = Note.objects.filter(
                student=request.user,
                matiere=matiere,
                type=Note.Type.EXAMEN,
            )
            if self.instance is not None:
                existing_exams = existing_exams.exclude(pk=self.instance.pk)
            if existing_exams.exists():
                raise serializers.ValidationError({'type': 'Une seule note d’examen est autorisée par matière.'})
        else:
            raise serializers.ValidationError({'type': 'Le type doit être CC ou EXAMEN.'})

        return attrs
