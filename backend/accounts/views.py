from django.contrib.auth import authenticate, login, logout
from django.core.cache import cache
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .serializers import RegisterSerializer, StudentSerializer


@api_view(['GET'])
@permission_classes([AllowAny])
@ensure_csrf_cookie
def csrf(request):
    return Response({'detail': 'Jeton CSRF prêt.'})


@api_view(['POST'])
@permission_classes([AllowAny])
def register(request):
    serializer = RegisterSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    student = serializer.save()
    login(request, student)
    return Response(StudentSerializer(student).data, status=status.HTTP_201_CREATED)


@api_view(['POST'])
@permission_classes([AllowAny])
def login_view(request):
    email = str(request.data.get('email', '')).strip().lower()
    password = str(request.data.get('password', ''))
    client_ip = request.META.get('REMOTE_ADDR', 'unknown')
    cache_key = f'login_attempts:{client_ip}:{email}'
    attempts = cache.get(cache_key, 0)
    if attempts >= 5:
        return Response(
            {'detail': 'Trop de tentatives. Réessayez dans 15 minutes.'},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    student = authenticate(request, username=email, password=password)
    if student is None:
        cache.set(cache_key, attempts + 1, timeout=15 * 60)
        return Response(
            {'detail': 'Adresse e-mail ou mot de passe incorrect.'},
            status=status.HTTP_401_UNAUTHORIZED,
        )

    cache.delete(cache_key)
    login(request, student)
    return Response(StudentSerializer(student).data)


@api_view(['POST'])
@permission_classes([AllowAny])
def logout_view(request):
    logout(request)
    return Response({'detail': 'Déconnexion réussie.'})


@api_view(['GET'])
@permission_classes([AllowAny])
def me(request):
    if not request.user.is_authenticated:
        return Response({'authenticated': False})
    return Response(StudentSerializer(request.user).data)


# DRF exempts API views by default; public auth mutations must pass Django's CSRF middleware.
register.csrf_exempt = False
login_view.csrf_exempt = False
logout_view.csrf_exempt = False
