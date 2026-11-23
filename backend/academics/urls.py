from django.urls import path

from .views import choices, my_subjects

urlpatterns = [
    path('choices/', choices),
    path('subjects/', my_subjects),
]
