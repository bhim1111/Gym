from datetime import date

from django.contrib.auth import get_user_model

from gym.models import Gym, Member, Plan, Staff

PASSWORD = "correct-horse-battery"
TODAY = date(2026, 5, 31)


def make_gym(name, **fields):
    gym = Gym.objects.create(name=name, demo_date=TODAY, **fields)
    Plan.objects.create(gym=gym, tier="gold", monthly_price=50, target_members=10)
    return gym


def make_staff(gym, role):
    email = f"{role}-{gym.pk}@example.com"
    # force_login needs no real password, and hashing one per user is slow.
    user = get_user_model().objects.create(username=email, email=email, first_name=role.title())
    Staff.objects.create(gym=gym, user=user, role=role)
    return user


def make_member(gym, name="Asha", **fields):
    return Member.objects.create(gym=gym, name=name, plan=gym.plans.first(), joined_on=date(2026, 1, 5), **fields)
