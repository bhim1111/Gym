from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import SAFE_METHODS, BasePermission

from ..models import Staff

OWNER, MANAGER, RECEPTION, TRAINER = Staff.Role.values
EVERYONE = {OWNER, MANAGER, RECEPTION, TRAINER}
FRONT_DESK = {OWNER, MANAGER, RECEPTION}
MANAGEMENT = {OWNER, MANAGER}
COACHING = {OWNER, MANAGER, TRAINER}


class RolePermission(BasePermission):
    """Reads read_roles and write_roles from the view. A view without them allows owners only."""

    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            return False
        if request.gym is None:
            raise PermissionDenied("Your account is not linked to an active gym.")
        reading = request.method in SAFE_METHODS
        roles = getattr(view, "read_roles" if reading else "write_roles", {OWNER})
        if request.role not in roles:
            return False
        if not reading and request.gym.read_only():
            raise PermissionDenied("The subscription has ended, so the account is read-only. Contact your provider to renew.")
        return True
