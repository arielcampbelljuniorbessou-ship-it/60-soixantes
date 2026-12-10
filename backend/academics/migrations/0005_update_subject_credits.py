from django.db import migrations


SUBJECTS = [
    ('Langage PHP', 3),
    ('Node.JS', 2),
    ('Introduction aux techniques de collecte de données', 3),
    ('Introduction à la BI/Big Data', 3),
    ('Analyse de données', 2),
    ("Introduction à l'apprentissage : Machine learning", 2),
    ('Investigation numérique', 3),
    ('Routage inter VLAN', 2),
    ('Administration système : Windows et Linux', 2),
    ('Fondamentaux UI/UX design', 2),
    ('Anglais technique', 2),
    ('Développement personnel : Leadership', 1),
    ('Gestion de projets', 2),
    ('Projet fin de semestre', 1),
]

PREVIOUS_COEFFICIENTS = {
    'Introduction aux techniques de collecte de données': 2,
    "Introduction à l'apprentissage : Machine learning": 3,
    'Investigation numérique': 2,
    'Routage inter VLAN': 1,
    'Anglais technique': 1,
    'Développement personnel : Leadership': 2,
    'Gestion de projets': 3,
    'Projet fin de semestre': 3,
}


def update_subject_credits(apps, schema_editor):
    using = schema_editor.connection.alias
    Filiere = apps.get_model('academics', 'Filiere')
    Promo = apps.get_model('academics', 'Promo')
    Matiere = apps.get_model('academics', 'Matiere')

    filiere = Filiere.objects.using(using).filter(name='X').first()
    promo = Promo.objects.using(using).filter(label='2026-2027').first()
    if filiere is None or promo is None:
        return

    for name, coefficient in SUBJECTS:
        Matiere.objects.using(using).update_or_create(
            filiere_id=filiere.pk,
            promo_id=promo.pk,
            name=name,
            defaults={'coefficient': coefficient},
        )


def restore_previous_coefficients(apps, schema_editor):
    using = schema_editor.connection.alias
    Filiere = apps.get_model('academics', 'Filiere')
    Promo = apps.get_model('academics', 'Promo')
    Matiere = apps.get_model('academics', 'Matiere')

    filiere = Filiere.objects.using(using).filter(name='X').first()
    promo = Promo.objects.using(using).filter(label='2026-2027').first()
    if filiere is None or promo is None:
        return

    for name, coefficient in PREVIOUS_COEFFICIENTS.items():
        Matiere.objects.using(using).filter(
            filiere_id=filiere.pk,
            promo_id=promo.pk,
            name=name,
        ).update(coefficient=coefficient)


class Migration(migrations.Migration):
    dependencies = [
        ('academics', '0004_replace_seed_subjects_v1'),
    ]

    operations = [
        migrations.RunPython(update_subject_credits, restore_previous_coefficients),
    ]
