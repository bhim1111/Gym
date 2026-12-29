from django.contrib import admin
from django.urls import include, path

from .views import dashboard

urlpatterns = [
    path("", dashboard, name="dashboard"),
    path("api/", include("gym.api.urls")),
    path("admin/", admin.site.urls),
]
