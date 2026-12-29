"""Fills a new demo site: sample data and one login, taken from DEMO_EMAIL and DEMO_PASSWORD.

Runs on every deploy. It does nothing without those variables and never changes what already exists.
"""
import os

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email
from django.db import transaction

from gym.management.commands import seed_demo
from gym.models import Gym, Staff

User = get_user_model()


class Command(BaseCommand):
    help = __doc__

    @transaction.atomic
    def handle(self, *args, **options):
        email = os.environ.get("DEMO_EMAIL", "").strip().lower()
        password = os.environ.get("DEMO_PASSWORD", "")
        if not email or not password:
            self.stdout.write("DEMO_EMAIL and DEMO_PASSWORD are not set, so no demo was made.")
            return
        if not Gym.objects.exists():
            call_command("seed_demo", stdout=self.stdout)
        demo = Gym.objects.filter(demo_date__isnull=False).first()
        if demo and not demo.personaltrainings.exists():  # a demo made before personal training existed
            seed_demo.Command().add_personal_training(demo)
        if User.objects.exists():
            self.stdout.write("A login already exists, so none was added.")
            return
        gym = Gym.objects.filter(demo_date__isnull=False).first()
        if not gym:
            raise CommandError("This site has a real gym. Use create_gym to add its owner.")
        user = User(username=email, email=email, first_name="Demo", last_name="Owner")
        try:
            validate_email(email)
            validate_password(password, user)
        except ValidationError as error:
            raise CommandError(f"Change DEMO_EMAIL or DEMO_PASSWORD: {' '.join(error.messages)}")
        user.set_password(password)
        user.save()
        # An owner of the demo gym only, not a vendor account, because the site is public.
        Staff.objects.create(gym=gym, user=user, role=Staff.Role.OWNER)
        self.stdout.write(f"Sign in with {email}.")
