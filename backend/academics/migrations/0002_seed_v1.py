from django.db import migrations


def seed_v1(apps, schema_editor):
    Filiere = apps.get_model('academics', 'Filiere')
    Promo = apps.get_model('academics', 'Promo')
    Matiere = apps.get_model('academics', 'Matiere')

    filiere, _ = Filiere.objects.get_or_create(
        name='X',
        defaults={'cycle': 'Licence', 'level': 2},
    )
    promo, _ = Promo.objects.get_or_create(label='2026-2027')
    Matiere.objects.get_or_create(
        filiere=filiere,
        promo=promo,
        name='Matière 1',
        defaults={'coefficient': 3},
    )
    Matiere.objects.get_or_create(
        filiere=filiere,
        promo=promo,
        name='Matière 2',
        defaults={'coefficient': 2},
    )


def remove_seed_v1(apps, schema_editor):
    Filiere = apps.get_model('academics', 'Filiere')
    Promo = apps.get_model('academics', 'Promo')
    Matiere = apps.get_model('academics', 'Matiere')

    Matiere.objects.filter(
        filiere__name='X',
        promo__label='2026-2027',
        name__in=['Matière 1', 'Matière 2'],
    ).delete()
    Promo.objects.filter(label='2026-2027').delete()
    Filiere.objects.filter(name='X').delete()


class Migration(migrations.Migration):
    dependencies = [
        ('academics', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(seed_v1, remove_seed_v1),
    ]
