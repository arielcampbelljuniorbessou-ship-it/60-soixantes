from django.db import migrations


SUBJECTS = [
    ('Langage PHP', 3),
    ('Node.JS', 2),
    ('Introduction aux techniques de collecte de données', 2),
    ('Introduction à la BI/Big Data', 3),
    ('Analyse de données', 2),
    ("Introduction à l'apprentissage : Machine learning", 3),
    ('Investigation numérique', 2),
    ('Routage inter VLAN', 1),
    ('Administration système : Windows et Linux', 2),
    ('Anglais technique', 1),
    ('Développement personnel : Leadership', 2),
    ('Gestion de projets', 3),
    ('Projet fin de semestre', 3),
]


def replace_subjects(apps, schema_editor):
    Filiere = apps.get_model('academics', 'Filiere')
    Promo = apps.get_model('academics', 'Promo')
    Matiere = apps.get_model('academics', 'Matiere')

    filiere = Filiere.objects.filter(name='X').first()
    promo = Promo.objects.filter(label='2026-2027').first()
    if filiere is None or promo is None:
        return

    replacements = {
        'Matière 1': ('Langage PHP', 3),
        'Matière 2': ('Node.JS', 2),
    }
    for old_name, (new_name, coefficient) in replacements.items():
        Matiere.objects.filter(
            filiere=filiere,
            promo=promo,
            name=old_name,
        ).update(name=new_name, coefficient=coefficient)

    existing_names = set(
        Matiere.objects.filter(filiere=filiere, promo=promo).values_list('name', flat=True)
    )
    for name, coefficient in SUBJECTS:
        if name not in existing_names:
            Matiere.objects.create(
                filiere=filiere,
                promo=promo,
                name=name,
                coefficient=coefficient,
            )


def restore_placeholder_subjects(apps, schema_editor):
    Filiere = apps.get_model('academics', 'Filiere')
    Promo = apps.get_model('academics', 'Promo')
    Matiere = apps.get_model('academics', 'Matiere')

    filiere = Filiere.objects.filter(name='X').first()
    promo = Promo.objects.filter(label='2026-2027').first()
    if filiere is None or promo is None:
        return

    Matiere.objects.filter(
        filiere=filiere,
        promo=promo,
        name__in=[name for name, _ in SUBJECTS],
    ).exclude(name__in=['Langage PHP', 'Node.JS']).delete()

    Matiere.objects.filter(
        filiere=filiere,
        promo=promo,
        name='Langage PHP',
    ).update(name='Matière 1', coefficient=3)
    Matiere.objects.filter(
        filiere=filiere,
        promo=promo,
        name='Node.JS',
    ).update(name='Matière 2', coefficient=2)


class Migration(migrations.Migration):
    dependencies = [
        ('academics', '0003_alter_matiere_coefficient_and_more'),
    ]

    operations = [
        migrations.RunPython(replace_subjects, restore_placeholder_subjects),
    ]
