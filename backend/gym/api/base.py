"""Defaults named in REST_FRAMEWORK. Kept apart from the views, which import them indirectly."""
from django.db.models import ProtectedError
from rest_framework import status
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import exception_handler


class Pages(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 200


def handle_error(error, context):
    if isinstance(error, ProtectedError):
        return Response({"detail": "This is still in use by other records, so it cannot be deleted."}, status=status.HTTP_409_CONFLICT)
    return exception_handler(error, context)
