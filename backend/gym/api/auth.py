from rest_framework.authentication import SessionAuthentication


class SessionAuth(SessionAuthentication):
    # A header here makes "not signed in" a 401, so the page can tell it from a 403.
    def authenticate_header(self, request):
        return "Session"
