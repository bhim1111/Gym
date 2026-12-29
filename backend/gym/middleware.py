from django.utils import timezone

from .models import Gym, Staff


class GymMiddleware:
    """Sets request.gym and request.role, and works in that gym's time zone."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.gym, request.role = self.identify(request.user)
        if request.gym is None:
            return self.get_response(request)
        with timezone.override(request.gym.timezone):
            return self.get_response(request)

    @staticmethod
    def identify(user):
        if not user.is_authenticated:
            return None, None
        staff = Staff.objects.select_related("gym").filter(user=user).first()
        if staff:
            return (staff.gym, staff.role) if staff.gym.is_active else (None, None)
        if user.is_superuser:  # the vendor sees the oldest gym with full rights
            return Gym.objects.order_by("id").first(), Staff.Role.OWNER
        return None, None
