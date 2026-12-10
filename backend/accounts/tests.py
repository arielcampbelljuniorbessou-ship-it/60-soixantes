import json

from django.test import Client, TestCase

from academics.models import Filiere, Promo

from .models import Student


class AuthenticationSecurityTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.filiere = Filiere.objects.get(name='X')
        cls.promo = Promo.objects.get(label='2026-2027')

    def setUp(self):
        self.client = Client(enforce_csrf_checks=True)

    def csrf_token(self):
        response = self.client.get('/api/auth/csrf/')
        self.assertEqual(response.status_code, 200)
        return self.client.cookies['csrftoken'].value

    def test_registration_requires_csrf(self):
        response = self.client.post(
            '/api/auth/register/',
            data=json.dumps({
                'email': 'student@example.com',
                'password': 'SafePassphrase!7',
                'filiere': str(self.filiere.id),
                'promo': str(self.promo.id),
            }),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 403)
        self.assertFalse(Student.objects.exists())

    def test_registration_accepts_email_and_hashes_password(self):
        token = self.csrf_token()
        response = self.client.post(
            '/api/auth/register/',
            data=json.dumps({
                'email': 'Student@Example.com',
                'password': 'SafePassphrase!7',
                'filiere': str(self.filiere.id),
                'promo': str(self.promo.id),
            }),
            content_type='application/json',
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 201)
        student = Student.objects.get()
        self.assertEqual(student.email, 'student@example.com')
        self.assertTrue(student.password.startswith('argon2$'))
        self.assertIn('_auth_user_id', self.client.session)
        self.assertTrue(response.cookies['sessionid']['httponly'])

    def test_login_requires_csrf(self):
        Student.objects.create_user(
            email='student@example.com',
            password='SafePassphrase!7',
            filiere=self.filiere,
            promo=self.promo,
        )

        response = self.client.post(
            '/api/auth/login/',
            data=json.dumps({
                'email': 'student@example.com',
                'password': 'SafePassphrase!7',
            }),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 403)

    def test_me_reports_no_student_without_exposing_account_data(self):
        response = self.client.get('/api/auth/me/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {'authenticated': False})

    def test_security_headers_are_present(self):
        response = self.client.get('/api/auth/csrf/')

        self.assertEqual(response['X-Content-Type-Options'], 'nosniff')
        self.assertEqual(response['X-Frame-Options'], 'DENY')
        self.assertIn("default-src 'self'", response['Content-Security-Policy'])
        self.assertIn("worker-src 'self'", response['Content-Security-Policy'])
        self.assertIn("manifest-src 'self'", response['Content-Security-Policy'])

    def test_login_with_csrf_starts_session(self):
        Student.objects.create_user(
            email='student@example.com',
            password='SafePassphrase!7',
            filiere=self.filiere,
            promo=self.promo,
        )
        token = self.csrf_token()

        response = self.client.post(
            '/api/auth/login/',
            data=json.dumps({
                'email': 'STUDENT@example.com',
                'password': 'SafePassphrase!7',
            }),
            content_type='application/json',
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['email'], 'student@example.com')
        self.assertIn('_auth_user_id', self.client.session)

    def test_logout_clears_anonymous_session_and_requires_csrf(self):
        forbidden = self.client.post(
            '/api/auth/logout/',
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(forbidden.status_code, 403)

        token = self.csrf_token()
        response = self.client.post(
            '/api/auth/logout/',
            data=json.dumps({}),
            content_type='application/json',
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {'detail': 'Déconnexion réussie.'})
        self.assertEqual(self.client.get('/api/auth/me/').json(), {'authenticated': False})
