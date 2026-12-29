"""Sets up a new customer: the gym, its three plans and the owner's login."""
from getpass import getpass

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email
from django.db import transaction

from gym.models import Gym, Plan, Staff

User = get_user_model()


class Command(BaseCommand):
    help = "Create a gym and its owner. The password is asked for, never passed on the command line."

    def add_arguments(self, parser):
        parser.add_argument("name", help="Gym name, in quotes")
        parser.add_argument("--owner", required=True, help="Owner's full name, in quotes")
        parser.add_argument("--email", required=True, help="Owner's email, used to sign in")
        parser.add_argument("--timezone", default="Asia/Kathmandu")

    def handle(self, *args, **options):
        email = options["email"].lower()
        if User.objects.filter(username__iexact=email).exists():
            raise CommandError("This email already has an account.")
        gym = Gym(name=options["name"], timezone=options["timezone"], email=email)
        user = User(username=email, email=email, first_name=options["owner"])
        try:
            validate_email(email)
            gym.full_clean()
            password = getpass("Password for the owner: ")
            if password != getpass("Password again: "):
                raise CommandError("The passwords do not match.")
            validate_password(password, user)
        except ValidationError as error:
            raise CommandError(" ".join(error.messages))

        with transaction.atomic():
            gym.save()
            for tier in Plan.Tier.values:
                Plan.objects.create(gym=gym, tier=tier, monthly_price=0, target_members=0)
            user.set_password(password)
            user.save()
            Staff.objects.create(gym=gym, user=user, role=Staff.Role.OWNER)
        self.stdout.write(self.style.SUCCESS(f"{gym.name} is ready. {options['owner']} can sign in with {email}."))
