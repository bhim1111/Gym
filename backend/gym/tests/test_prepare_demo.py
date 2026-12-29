import os
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import CommandError, call_command
from django.test import TestCase

from gym.models import Gym, Staff
from gym.tests.helpers import make_gym, make_staff


class PrepareDemoTests(TestCase):
    def setUp(self):
        cache.clear()  # sign-in attempts are counted across tests
        self.gym = make_gym("Demo")

    def run_with(self, password, email="Demo@Example.com"):
        with patch.dict(os.environ, {"DEMO_EMAIL": email, "DEMO_PASSWORD": password}):
            call_command("prepare_demo", stdout=StringIO())

    def signs_in(self, password):
        reply = self.client.post("/api/login/", {"username": "demo@example.com", "password": password}, content_type="application/json")
        self.assertIn(reply.status_code, (200, 400))  # never the attempt limit
        return reply.status_code == 200

    def test_login_follows_the_variables(self):
        make_staff(self.gym, "manager")  # other logins do not get in the way
        self.run_with("first-long-secret")
        self.assertTrue(self.signs_in("first-long-secret"))
        self.run_with("second-long-secret")
        self.assertTrue(self.signs_in("second-long-secret"))
        self.assertFalse(self.signs_in("first-long-secret"))
        self.assertEqual(Staff.objects.filter(role="owner").count(), 1)

    def test_invisible_space_after_a_pasted_value(self):
        for ending in ("\n", " ", "\r\n"):
            self.run_with(f"secret-ending-{len(ending)}{ending}", email=f"demo@example.com{ending}")
            self.assertTrue(self.signs_in(f"secret-ending-{len(ending)}"))

    def test_plain_username(self):
        self.run_with("first-long-secret", email="Rowx")
        reply = self.client.post("/api/login/", {"username": "Rowx", "password": "first-long-secret"}, content_type="application/json")
        self.assertEqual(reply.status_code, 200)

    def test_weak_password_changes_nothing(self):
        self.run_with("first-long-secret")
        with self.assertRaises(CommandError):
            self.run_with("123")
        self.assertTrue(self.signs_in("first-long-secret"))

    def test_a_real_gyms_login_is_never_touched(self):
        Gym.objects.create(name="Real")
        user = get_user_model().objects.create_user("demo@example.com", password="their-own-secret")
        Staff.objects.create(gym=Gym.objects.get(name="Real"), user=user, role="owner")
        with self.assertRaises(CommandError):
            self.run_with("new-long-secret")
        self.assertTrue(self.signs_in("their-own-secret"))
