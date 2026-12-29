"""Fills a new demo site: sample data and one login, taken from DEMO_EMAIL and DEMO_PASSWORD.

Runs on every deploy, and does nothing without those variables. The demo login always follows them,
so changing DEMO_PASSWORD and deploying again is how a forgotten password is reset.
"""
import os

from django.contrib.auth import authenticate, get_user_model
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
        # A space or line break after a pasted value cannot be seen, and nobody types it when signing in.
        password = os.environ.get("DEMO_PASSWORD", "").strip()
        if not email or not password:
            self.stdout.write("DEMO_EMAIL and DEMO_PASSWORD are not set, so no demo was made.")
            return
        if not Gym.objects.exists():
            call_command("seed_demo", stdout=self.stdout)
        demo = Gym.objects.filter(demo_date__isnull=False).first()
        if demo and not demo.personaltrainings.exists():  # a demo made before personal training existed
            seed_demo.Command().add_personal_training(demo)
        gym = Gym.objects.filter(demo_date__isnull=False).first()
        if not gym:
            raise CommandError("This site has a real gym. Use create_gym to add its owner.")
        user = User.objects.filter(username__iexact=email).first()
        if user and not Staff.objects.filter(user=user, gym=gym).exists():
            raise CommandError("This email belongs to a login outside the demo, so it was not changed.")
        if user and user.is_active and user.check_password(password):
            self.stdout.write("The demo login is already up to date.")
            return
        is_email = "@" in email
        user = user or User(username=email, email=email if is_email else "", first_name="Demo", last_name="Owner")
        try:
            (validate_email if is_email else User.username_validator)(email)
            validate_password(password, user)
        except ValidationError as error:
            raise CommandError(f"Change DEMO_EMAIL or DEMO_PASSWORD: {' '.join(error.messages)}")
        user.set_password(password)
        user.is_active = True
        user.save()
        # An owner of the demo gym only, not a vendor account, because the site is public.
        Staff.objects.get_or_create(user=user, defaults={"gym": gym, "role": Staff.Role.OWNER})
        if authenticate(username=email, password=password) is None:
            raise CommandError("The demo login was saved but does not work.")
        self.stdout.write("The demo login now matches DEMO_EMAIL and DEMO_PASSWORD.")
