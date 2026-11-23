from django.shortcuts import render

# Create your views here.
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from .models import Filiere, Matiere, Promo
from .serializers import FiliereSerializer, MatiereSerializer, PromoSerializer


@api_view(['GET'])
@permission_classes([AllowAny])
def choices(request):
    return Response({
        'filieres': FiliereSerializer(Filiere.objects.all(), many=True).data,
        'promos': PromoSerializer(Promo.objects.all(), many=True).data,
    })


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def my_subjects(request):
    matieres = Matiere.objects.filter(
        filiere=request.user.filiere,
        promo=request.user.promo,
    )
    return Response(MatiereSerializer(matieres, many=True).data)
