from django.db import models

# Create your models here.
import uuid

from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models


class StudentManager(BaseUserManager):
    def create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError("L'adresse e-mail est obligatoire.")

        email = self.normalize_email(email).strip().lower()
        student = self.model(email=email, **extra_fields)
        student.set_password(password)
        student.save(using=self._db)
        return student

    def create_superuser(self, email, password=None, **extra_fields):
        raise RuntimeError("La création d'un compte administrateur est interdite.")


class Student(AbstractBaseUser, PermissionsMixin):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True)
    filiere = models.ForeignKey(
        'academics.Filiere',
        on_delete=models.PROTECT,
        related_name='students',
    )
    promo = models.ForeignKey(
        'academics.Promo',
        on_delete=models.PROTECT,
        related_name='students',
    )
    is_active = models.BooleanField(default=True)

    objects = StudentManager()

    USERNAME_FIELD = 'email'
    REQUIRED_FIELDS = ['filiere', 'promo']

    class Meta:
        verbose_name = 'étudiant'
        verbose_name_plural = 'étudiants'

    def __str__(self):
        return self.email
