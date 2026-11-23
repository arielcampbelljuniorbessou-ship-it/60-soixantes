from django.shortcuts import render

# Create your views here.
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.viewsets import ModelViewSet
from django.db import transaction

from .models import AverageSnapshot, Note
from .permissions import IsStudentOwner
from .serializers import NoteSerializer
from .services import build_dashboard, record_average_snapshot


class NoteViewSet(ModelViewSet):
    serializer_class = NoteSerializer
    permission_classes = [IsAuthenticated, IsStudentOwner]
    http_method_names = ['get', 'post', 'patch', 'delete', 'head', 'options']

    def get_queryset(self):
        return Note.objects.filter(
            student=self.request.user,
            matiere__filiere=self.request.user.filiere,
            matiere__promo=self.request.user.promo,
        ).select_related('matiere')

    def perform_create(self, serializer):
        with transaction.atomic():
            serializer.save(student=self.request.user)
            record_average_snapshot(self.request.user)

    def perform_update(self, serializer):
        with transaction.atomic():
            serializer.save()
            record_average_snapshot(self.request.user)

    def perform_destroy(self, instance):
        with transaction.atomic():
            super().perform_destroy(instance)
            record_average_snapshot(self.request.user)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def dashboard(request):
    data = build_dashboard(request.user)

    def decimal_or_none(value):
        return float(round(value, 2)) if value is not None else None

    return Response({
        'subjects': [
            {
                **subject,
                'cc_average': decimal_or_none(subject['cc_average']),
                'exam': decimal_or_none(subject['exam']),
                'average': decimal_or_none(subject['average']),
            }
            for subject in data['subjects']
        ],
        'general_average': decimal_or_none(data['general_average']),
        'message': data['message'],
        'history': [
            {
                'id': str(snapshot.id),
                'average': decimal_or_none(snapshot.average),
                'created_at': snapshot.created_at,
            }
            for snapshot in AverageSnapshot.objects.filter(student=request.user)
        ],
    })
