from decimal import Decimal

from django.core.exceptions import ValidationError
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import Student
from academics.models import Filiere, Matiere, Promo

from .models import AverageSnapshot, Note
from .services import build_dashboard


class GradeDashboardTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.filiere = Filiere.objects.get(name='X')
        cls.promo = Promo.objects.get(label='2026-2027')
        cls.matiere_one = Matiere.objects.get(
            filiere=cls.filiere,
            promo=cls.promo,
            name='Langage PHP',
        )
        cls.matiere_two = Matiere.objects.get(
            filiere=cls.filiere,
            promo=cls.promo,
            name='Node.JS',
        )
        cls.student = Student.objects.create_user(
            email='grade-student@example.com',
            password='SafePassphrase!7',
            filiere=cls.filiere,
            promo=cls.promo,
        )

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(user=self.student)

    def test_matiere_coefficient_must_be_positive(self):
        matiere = Matiere(
            name='Matière invalide',
            coefficient=0,
            filiere=self.filiere,
            promo=self.promo,
        )

        with self.assertRaises(ValidationError):
            matiere.full_clean()

    def test_seeded_subjects_use_the_credits_from_the_program(self):
        expected = {
            'Langage PHP': 3,
            'Node.JS': 2,
            'Introduction aux techniques de collecte de données': 3,
            'Introduction à la BI/Big Data': 3,
            'Analyse de données': 2,
            "Introduction à l'apprentissage : Machine learning": 2,
            'Investigation numérique': 3,
            'Routage inter VLAN': 2,
            'Administration système : Windows et Linux': 2,
            'Fondamentaux UI/UX design': 2,
            'Anglais technique': 2,
            'Développement personnel : Leadership': 1,
            'Gestion de projets': 2,
            'Projet fin de semestre': 1,
        }
        actual = dict(
            Matiere.objects.filter(
                filiere=self.filiere,
                promo=self.promo,
            ).values_list('name', 'coefficient')
        )

        self.assertEqual(actual, expected)

    def test_dashboard_normalizes_cc_and_applies_fixed_weights(self):
        Note.objects.create(
            student=self.student,
            matiere=self.matiere_one,
            type=Note.Type.CC,
            value=8,
            scale=10,
        )
        Note.objects.create(
            student=self.student,
            matiere=self.matiere_one,
            type=Note.Type.CC,
            value=12,
            scale=20,
        )
        Note.objects.create(
            student=self.student,
            matiere=self.matiere_one,
            type=Note.Type.EXAMEN,
            value=10,
            scale=20,
        )

        dashboard = build_dashboard(self.student)
        subject = next(item for item in dashboard['subjects'] if item['id'] == str(self.matiere_one.id))

        self.assertEqual(subject['cc_average'], Decimal('14'))
        self.assertEqual(subject['average'], Decimal('11.60'))
        self.assertEqual(dashboard['general_average'], Decimal('11.60'))

    def test_dashboard_loads_subjects_and_notes_with_two_queries(self):
        with self.assertNumQueries(2):
            build_dashboard(self.student)

    def test_partial_components_are_provisional_and_general_average_is_weighted(self):
        Note.objects.create(
            student=self.student,
            matiere=self.matiere_one,
            type=Note.Type.CC,
            value=7,
            scale=10,
        )
        Note.objects.create(
            student=self.student,
            matiere=self.matiere_two,
            type=Note.Type.EXAMEN,
            value=12,
            scale=20,
        )

        dashboard = build_dashboard(self.student)
        first = next(item for item in dashboard['subjects'] if item['id'] == str(self.matiere_one.id))
        second = next(item for item in dashboard['subjects'] if item['id'] == str(self.matiere_two.id))

        self.assertEqual(first['average'], Decimal('14'))
        self.assertEqual(second['average'], Decimal('12'))
        self.assertEqual(dashboard['general_average'], Decimal('13.20'))

    def test_note_create_update_delete_each_records_student_snapshot(self):
        payload = {
            'matiere': str(self.matiere_one.id),
            'type': 'CC',
            'value': '8',
            'scale': 10,
        }
        created = self.client.post('/api/grades/notes/', payload, format='json')
        self.assertEqual(created.status_code, 201)
        note_url = f"/api/grades/notes/{created.data['id']}/"

        updated = self.client.patch(note_url, {'value': '6'}, format='json')
        self.assertEqual(updated.status_code, 200)

        deleted = self.client.delete(note_url)
        self.assertEqual(deleted.status_code, 204)

        snapshots = list(
            AverageSnapshot.objects.filter(student=self.student).values_list('average', flat=True)
        )
        self.assertCountEqual(snapshots, [Decimal('16.00'), Decimal('12.00'), None])

        dashboard = self.client.get('/api/grades/dashboard/')
        self.assertEqual(dashboard.status_code, 200)
        self.assertCountEqual(
            [entry['average'] for entry in dashboard.data['history']],
            [16.0, 12.0, None],
        )

    def test_student_cannot_read_or_change_another_students_note(self):
        other_student = Student.objects.create_user(
            email='other-grade-student@example.com',
            password='SafePassphrase!7',
            filiere=self.filiere,
            promo=self.promo,
        )
        note = Note.objects.create(
            student=other_student,
            matiere=self.matiere_one,
            type=Note.Type.CC,
            value=8,
            scale=10,
        )

        response = self.client.get('/api/grades/notes/')
        delete_response = self.client.delete(f'/api/grades/notes/{note.id}/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, [])
        self.assertEqual(delete_response.status_code, 404)

    def test_patch_cannot_create_a_second_exam_for_the_same_subject(self):
        Note.objects.create(
            student=self.student,
            matiere=self.matiere_one,
            type=Note.Type.EXAMEN,
            value=12,
            scale=20,
        )
        continuous_assessment = Note.objects.create(
            student=self.student,
            matiere=self.matiere_one,
            type=Note.Type.CC,
            value=8,
            scale=10,
        )

        response = self.client.patch(
            f'/api/grades/notes/{continuous_assessment.id}/',
            {'type': 'EXAMEN'},
            format='json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Note.objects.filter(student=self.student, matiere=self.matiere_one, type='EXAMEN').count(), 1)
