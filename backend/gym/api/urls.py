from django.urls import path, re_path
from rest_framework.routers import SimpleRouter

from . import views

router = SimpleRouter()
SAME = {"staff", "audit", "leave", "payroll", "stock", "equipment", "pt"}  # no plural
for name in ["plan", "trainer", "workout", "diet", "member", "batch", "payment", "expense", "staff", "audit",
             "employee", "leave", "payroll", "payslip", "product", "stock", "equipment", "pt"]:
    viewset = getattr(views, f"{name.title()}ViewSet")
    router.register("batches" if name == "batch" else name if name in SAME else f"{name}s", viewset, basename=name)

urlpatterns = [
    path("session/", views.SessionView.as_view(), name="session"),
    path("login/", views.LoginView.as_view(), name="login"),
    path("logout/", views.LogoutView.as_view(), name="logout"),
    path("password/", views.PasswordView.as_view(), name="password"),
    path("dashboard/", views.DashboardView.as_view(), name="dashboard-api"),
    path("alerts/", views.AlertsView.as_view(), name="alerts"),
    path("gym/", views.GymView.as_view(), name="gym"),
    path("attendance/", views.AttendanceView.as_view(), name="attendance"),
    path("report/", views.ReportView.as_view(), name="report"),
    path("health/", views.HealthView.as_view(), name="health"),
    re_path(r"^export/(?P<kind>members|payments|expenses|sales|payroll|pt)/$", views.ExportView.as_view(), name="export"),
    *router.urls,
]
