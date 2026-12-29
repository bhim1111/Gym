import csv
import os
from datetime import date, timedelta

from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.db import connection
from django.db import transaction
from django.db.models import Count, F, Q, Sum
from django.db.models.functions import TruncMonth
from django.http import StreamingHttpResponse
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import mixins, status
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework.viewsets import GenericViewSet, ModelViewSet

from .. import services, stats
from ..middleware import GymMiddleware
from ..models import (
    Attendance, AuditLog, Batch, CheckIn, DietChart, Employee, Equipment, Expense, Leave, Member, Payment, PayrollRun,
    Payslip, PersonalTraining, Plan, Product, Staff, StockEntry, WorkoutRoutine,
)
from . import serializers as s
from .permissions import COACHING, EVERYONE, FRONT_DESK, MANAGEMENT, OWNER


# --- Signing in -------------------------------------------------------------

def session_info(request):
    if not request.user.is_authenticated or request.gym is None:
        return {"user": None}
    gym, user = request.gym, request.user
    today = gym.today()
    ends = gym.subscription_ends_on
    return {
        "user": {"name": user.get_full_name() or user.username, "role": request.role, "roleLabel": Staff.Role(request.role).label},
        "gym": s.GymSerializer(gym).data,
        "today": today,
        "readOnly": gym.read_only(),
        "subscription": {"plan": gym.get_subscription_display(), "daysLeft": max((ends - today).days, 0) if ends else None},
    }


@method_decorator(ensure_csrf_cookie, name="dispatch")
class SessionView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response(session_info(request))


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        name, password = request.data.get("username"), request.data.get("password")
        if not isinstance(name, str) or not isinstance(password, str):
            raise ValidationError("Enter your email and password.")
        name = name.strip()
        user = authenticate(request, username=name.lower(), password=password) or authenticate(request, username=name, password=password)
        if user is None:
            raise ValidationError("The email or password is not correct.")
        request._request.gym, request._request.role = GymMiddleware.identify(user)
        if request._request.gym is None:
            raise ValidationError("This account is not linked to an active gym.")
        login(request._request, user)
        request._request.user = request.user = user
        return Response(session_info(request))


class LogoutView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        logout(request._request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PasswordView(APIView):
    read_roles = write_roles = EVERYONE

    def post(self, request):
        new = request.data.get("new_password")
        if not request.user.check_password(str(request.data.get("current_password", ""))):
            raise ValidationError({"current_password": "This is not your current password."})
        if not isinstance(new, str):
            raise ValidationError({"new_password": "Enter a new password."})
        try:
            s.check_password(new, request.user)
        except ValidationError as error:
            raise ValidationError({"new_password": error.detail})
        request.user.set_password(new)
        request.user.save()
        update_session_auth_hash(request._request, request.user)
        services.log(request, "Changed password", request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Records ----------------------------------------------------------------

class GymRecords(GenericViewSet):
    """Limits every query to the signed-in user's gym and logs every change.

    List it before the mixins, so that its perform_ methods are the ones used.
    """

    model = None
    search = ()
    read_roles = EVERYONE
    write_roles = MANAGEMENT

    def get_queryset(self):
        records = self.model.objects.filter(gym=self.request.gym)
        term = self.request.query_params.get("search", "").strip()
        if term and self.search:
            match = Q()
            for field in self.search:
                match |= Q(**{f"{field}__icontains": term})
            records = records.filter(match)
        return records

    def log(self, verb, record):
        services.log(self.request, f"{verb} {self.model._meta.verbose_name}", record)

    def perform_create(self, serializer):
        self.log("Added", serializer.save(gym=self.request.gym))

    def perform_update(self, serializer):
        self.log("Changed", serializer.save())

    def perform_destroy(self, record):
        name = str(record)
        record.delete()
        self.log("Deleted", name)


class FullRecords(GymRecords, ModelViewSet):
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]


class PlanViewSet(FullRecords):
    model, serializer_class = Plan, s.PlanSerializer
    write_roles = {OWNER}


class TrainerViewSet(GymRecords, mixins.ListModelMixin):
    """Names for the batch form. The full records are under employees."""

    model, serializer_class = Employee, s.TrainerSerializer

    def get_queryset(self):
        return super().get_queryset().filter(job=Employee.Job.TRAINER, left_on=None)


class WorkoutViewSet(FullRecords):
    model, serializer_class = WorkoutRoutine, s.WorkoutSerializer
    search = ("name", "goal")
    write_roles = COACHING

    def get_queryset(self):
        return super().get_queryset().annotate(member_count=Count("members", filter=Q(members__left_on=None))).order_by(*self.model._meta.ordering)


class DietViewSet(WorkoutViewSet):
    model, serializer_class = DietChart, s.DietSerializer


class MemberViewSet(GymRecords, mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin, mixins.UpdateModelMixin):
    # No delete: ending a membership keeps the payment and attendance history.
    model, serializer_class = Member, s.MemberSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]
    search = ("name", "email", "phone")
    write_roles = FRONT_DESK

    def get_queryset(self):
        members = super().get_queryset().select_related("plan")
        today, wanted = self.request.gym.today(), self.request.query_params.get("status")
        week = today + timedelta(days=7)
        filters = {
            "current": Q(left_on=None),
            "active": Q(left_on=None, paid_until__gt=week),
            "due": Q(left_on=None, paid_until__range=(today, week)),
            "overdue": Q(left_on=None) & (Q(paid_until__lt=today) | Q(paid_until=None)),
            "left": Q(left_on__isnull=False),
        }
        if wanted in filters:
            members = members.filter(filters[wanted])
        plan = self.request.query_params.get("plan", "")
        return members.filter(plan_id=plan) if plan.isdigit() else members

    @transaction.atomic
    def perform_create(self, serializer):
        gym = self.request.gym
        joined = serializer.validated_data.get("joined_on", gym.today())
        first = serializer.validated_data.pop("first_payment", None)
        member = serializer.save(gym=gym, joined_on=joined)
        self.log("Added", member)
        if first:
            payment = services.record_payment(gym, member, user=self.request.user, **first)
            services.log(self.request, "Recorded payment", f"{payment} for {member}")
            member.refresh_from_db()

    @action(detail=True, methods=["post"], url_path="check-in")
    def check_in(self, request, pk=None):
        member = self.get_object()
        services.check_in(request.gym, member)
        self.log("Checked in", member)
        return Response(self.get_serializer(member).data)

    @action(detail=True, methods=["post"])
    def end(self, request, pk=None):
        member = self.get_object()
        if member.left_on:
            raise ValidationError("This membership has already ended.")
        member.left_on = request.gym.today()
        member.save(update_fields=["left_on"])
        member.batches.clear()
        self.log("Ended membership of", member)
        return Response(self.get_serializer(member).data)

    @action(detail=True, methods=["post"])
    def reactivate(self, request, pk=None):
        member = self.get_object()
        member.left_on = None
        member.save(update_fields=["left_on"])
        self.log("Reactivated", member)
        return Response(self.get_serializer(member).data)

    @action(detail=True)
    def history(self, request, pk=None):
        member = self.get_object()
        visits = member.check_ins.values_list("checked_in_at", flat=True)[:10]
        data = {"visits": visits, "batches": member.batches.values_list("name", flat=True)}
        if request.role in FRONT_DESK:
            packages = member.personal_training.select_related("member", "trainer").prefetch_related("done")[:10]
            data["personal_training"] = s.PtSerializer(packages, many=True, context={"request": request}).data
            data["payments"] = s.PaymentSerializer(member.payments.select_related("member", "recorded_by")[:10], many=True).data
        return Response(data)


class BatchViewSet(FullRecords):
    model, serializer_class = Batch, s.BatchSerializer
    search = ("name", "trainer__name")

    def get_queryset(self):
        return super().get_queryset().select_related("trainer").annotate(member_count=Count("members")).order_by(*self.model._meta.ordering)

    @action(detail=True, write_roles=FRONT_DESK)
    def members(self, request, pk=None):
        return Response(self.get_object().members.values("id", "name", "phone"))

    def change_member(self, request, change, verb):
        batch = self.get_object()
        field = s.own(Member)
        field.bind("member", self.get_serializer())
        try:
            member = field.to_internal_value(request.data.get("member"))
        except ValidationError as error:
            raise ValidationError({"member": error.detail})
        change(batch, member)
        services.log(request, verb, f"{member}, {batch}")
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"], write_roles=FRONT_DESK)
    def enrol(self, request, pk=None):
        return self.change_member(request, services.enrol, "Enrolled in batch")

    @action(detail=True, methods=["post"], write_roles=FRONT_DESK)
    def remove(self, request, pk=None):
        return self.change_member(request, lambda batch, member: batch.members.remove(member), "Removed from batch")


class PaymentViewSet(GymRecords, mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin):
    model, serializer_class = Payment, s.PaymentSerializer
    search = ("member__name", "member__email")
    read_roles = write_roles = FRONT_DESK

    def get_queryset(self):
        payments = super().get_queryset().select_related("member", "recorded_by")
        method = self.request.query_params.get("method")
        return payments.filter(method=method) if method in Payment.Method.values else payments

    def perform_create(self, serializer):
        serializer.instance = services.record_payment(self.request.gym, user=self.request.user, **serializer.validated_data)
        self.log("Recorded", f"{serializer.instance} for {serializer.instance.member}")

    @action(detail=True, methods=["post"], write_roles=MANAGEMENT)
    def void(self, request, pk=None):
        payment = services.void_payment(self.get_object())
        self.log("Voided", payment)
        return Response(self.get_serializer(payment).data)


class PtViewSet(GymRecords, mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin, mixins.UpdateModelMixin):
    model, serializer_class = PersonalTraining, s.PtSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]
    search = ("member__name", "member__phone", "trainer__name", "goal")
    write_roles = FRONT_DESK

    def get_queryset(self):
        packages = super().get_queryset().select_related("member", "trainer").prefetch_related("done")
        packages = packages.annotate(used=Count("done")).order_by(*self.model._meta.ordering)
        today, wanted = self.request.gym.today(), self.request.query_params.get("status")
        filters = {
            "active": Q(voided_at=None, ends_on__gte=today, used__lt=F("sessions")),
            "finished": Q(voided_at=None, used__gte=F("sessions")),
            "expired": Q(voided_at=None, ends_on__lt=today, used__lt=F("sessions")),
            "cancelled": Q(voided_at__isnull=False),
        }
        return packages.filter(filters[wanted]) if wanted in filters else packages

    def perform_create(self, serializer):
        serializer.instance = services.record_personal_training(self.request.gym, user=self.request.user, **serializer.validated_data)
        self.log("Added", serializer.instance)

    def reply(self, verb):
        package = self.get_object()
        self.log(verb, package)
        return Response(self.get_serializer(package).data)

    @action(detail=True, methods=["post"], write_roles=EVERYONE)
    def session(self, request, pk=None):
        services.mark_session(self.get_object())
        return self.reply("Marked a session of")

    @action(detail=True, methods=["post"], url_path="undo-session")
    def undo_session(self, request, pk=None):
        last = self.get_object().done.last()
        if not last:
            raise ValidationError("No sessions are marked yet.")
        last.delete()
        return self.reply("Removed the last session of")

    @action(detail=True, methods=["post"], write_roles=MANAGEMENT)
    def cancel(self, request, pk=None):
        services.cancel_personal_training(self.get_object())
        return self.reply("Cancelled")


class ExpenseViewSet(FullRecords):
    model, serializer_class = Expense, s.ExpenseSerializer
    search = ("note", "category")
    read_roles = MANAGEMENT

    def check_manual(self, expense):
        if expense.automatic:
            raise ValidationError("This came from payroll or a stock purchase. Reopen or void it there.")

    def perform_update(self, serializer):
        self.check_manual(serializer.instance)
        super().perform_update(serializer)

    def perform_destroy(self, record):
        self.check_manual(record)
        super().perform_destroy(record)


# --- HR and payroll ---------------------------------------------------------

class EmployeeViewSet(FullRecords):
    model, serializer_class = Employee, s.EmployeeSerializer
    search = ("name", "phone", "email", "speciality")
    read_roles = MANAGEMENT

    def get_queryset(self):
        employees, status_wanted = super().get_queryset(), self.request.query_params.get("status")
        today = self.request.gym.today()
        if status_wanted == "current":
            return employees.filter(Q(left_on=None) | Q(left_on__gte=today))
        return employees.filter(left_on__lt=today) if status_wanted == "left" else employees


class AttendanceView(APIView):
    """One day's sheet: everyone employed that day, with their mark if they have one."""

    read_roles = write_roles = MANAGEMENT

    def day(self, value):
        today = self.request.gym.today()
        try:
            day = date.fromisoformat(value or today.isoformat())
        except (TypeError, ValueError):
            raise ValidationError({"day": "Enter the date as YYYY-MM-DD."})
        if day > today:
            raise ValidationError({"day": "Attendance cannot be marked in advance."})
        return day

    def get(self, request):
        return self.sheet(self.day(request.query_params.get("day")))

    def sheet(self, day):
        request = self.request
        marks = dict(Attendance.objects.filter(gym=request.gym, day=day).values_list("employee_id", "status"))
        away = dict(Leave.objects.filter(
            gym=request.gym, status=Leave.Status.APPROVED, starts_on__lte=day, ends_on__gte=day).values_list("employee_id", "kind"))
        return Response([
            {"id": e.id, "name": e.name, "job": e.get_job_display(), "status": marks.get(e.id), "leave": away.get(e.id)}
            for e in services.employed_in(request.gym, day, day)
        ])

    def post(self, request):
        day, status_given = self.day(request.data.get("day")), request.data.get("status")
        ids = request.data.get("employees")
        if status_given not in Attendance.Status.values:
            raise ValidationError({"status": "Choose present, half or absent."})
        if not isinstance(ids, list) or not all(type(i) is int for i in ids):
            raise ValidationError({"employees": "Send a list of employees."})
        people = services.employed_in(request.gym, day, day).filter(pk__in=ids)
        if len(people) != len(set(ids)):
            raise ValidationError({"employees": "Someone in this list did not work here on this day."})
        Attendance.objects.bulk_create(
            [Attendance(gym=request.gym, employee=e, day=day, status=status_given) for e in people],
            update_conflicts=True, unique_fields=["employee", "day"], update_fields=["status"],
        )
        who = people[0].name if len(people) == 1 else f"{len(people)} people"
        services.log(request, f"Marked {status_given}", f"{who}, {day}")
        return self.sheet(day)


class LeaveViewSet(FullRecords):
    model, serializer_class = Leave, s.LeaveSerializer
    search = ("employee__name", "reason")
    read_roles = MANAGEMENT

    def get_queryset(self):
        leave, wanted = super().get_queryset().select_related("employee"), self.request.query_params.get("status")
        return leave.filter(status=wanted) if wanted in Leave.Status.values else leave

    def perform_update(self, serializer):
        if serializer.instance.status != Leave.Status.PENDING:
            raise ValidationError("This leave is already decided. Delete it and enter it again to change it.")
        super().perform_update(serializer)

    def decide(self, status_given, verb):
        leave = self.get_object()
        leave.status = status_given
        leave.save(update_fields=["status"])
        self.log(verb, leave)
        return Response(self.get_serializer(leave).data)

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        leave = self.get_object()
        s.LeaveSerializer(leave, data={}, partial=True, context={"request": request}).is_valid(raise_exception=True)
        return self.decide(Leave.Status.APPROVED, "Approved")

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        return self.decide(Leave.Status.REJECTED, "Rejected")


class PayrollViewSet(GymRecords, mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin, mixins.DestroyModelMixin):
    model, serializer_class = PayrollRun, s.PayrollSerializer
    read_roles = MANAGEMENT

    def get_queryset(self):
        return super().get_queryset().annotate(people=Count("payslips"), total=Sum("payslips__net")).order_by(*self.model._meta.ordering)

    def reply(self, run):
        return Response(self.get_serializer(self.get_queryset().get(pk=run.pk)).data)

    def perform_create(self, serializer):
        run = services.prepare_payroll(self.request.gym, serializer.validated_data["month"])
        serializer.instance = self.get_queryset().get(pk=run.pk)
        self.log("Prepared", run)

    def perform_destroy(self, run):
        if run.paid_on:
            raise ValidationError("A paid payroll cannot be deleted.")
        super().perform_destroy(run)

    @action(detail=True, methods=["post"])
    def recalculate(self, request, pk=None):
        return self.reply(services.fill_payroll(self.get_object()))

    @action(detail=True, methods=["post"])
    def pay(self, request, pk=None):
        run = services.pay_payroll(self.get_object())
        self.log("Paid", run)
        return self.reply(run)

    @action(detail=True, methods=["post"], write_roles={OWNER})
    def reopen(self, request, pk=None):
        run = services.reopen_payroll(self.get_object())
        self.log("Reopened", run)
        return self.reply(run)


class PayslipViewSet(GymRecords, mixins.ListModelMixin, mixins.UpdateModelMixin):
    model, serializer_class = Payslip, s.PayslipSerializer
    http_method_names = ["get", "patch", "head", "options"]
    search = ("employee__name",)
    read_roles = MANAGEMENT

    def get_queryset(self):
        slips, run = super().get_queryset().select_related("employee", "run"), self.request.query_params.get("run", "")
        return slips.filter(run_id=run) if run.isdigit() else slips

    def perform_update(self, serializer):
        if serializer.instance.run.paid_on:
            raise ValidationError("This payroll is already paid.")
        super().perform_update(serializer)


# --- Inventory --------------------------------------------------------------

class ProductViewSet(FullRecords):
    model, serializer_class = Product, s.ProductSerializer
    search = ("name",)
    read_roles = FRONT_DESK

    def get_queryset(self):
        products, wanted = super().get_queryset(), self.request.query_params.get("status")
        if wanted == "low":
            return products.filter(pk__in=stats.low_stock(self.request.gym))
        return products.filter(is_active=True) if wanted == "active" else products

    @transaction.atomic
    def perform_create(self, serializer):
        count = serializer.validated_data.pop("opening_stock", 0)
        super().perform_create(serializer)
        if count:
            services.record_stock(
                self.request.gym, serializer.instance, StockEntry.Kind.CORRECTION, count, user=self.request.user, note="Opening stock")
            serializer.instance.refresh_from_db()


class StockViewSet(GymRecords, mixins.ListModelMixin, mixins.CreateModelMixin):
    model, serializer_class = StockEntry, s.StockSerializer
    search = ("product__name", "note")
    read_roles = write_roles = FRONT_DESK

    def get_queryset(self):
        entries, kind = super().get_queryset().select_related("product"), self.request.query_params.get("kind")
        if self.request.role not in MANAGEMENT:  # purchase costs are for management
            entries = entries.filter(kind=StockEntry.Kind.SALE)
        return entries.filter(kind=kind) if kind in StockEntry.Kind.values else entries

    def perform_create(self, serializer):
        data = serializer.validated_data
        if data["kind"] != StockEntry.Kind.SALE and self.request.role not in MANAGEMENT:
            raise PermissionDenied("Only an owner or manager can change stock.")
        serializer.instance = services.record_stock(self.request.gym, user=self.request.user, **data)
        self.log("Added", serializer.instance)

    @action(detail=True, methods=["post"], write_roles=MANAGEMENT)
    def void(self, request, pk=None):
        entry = services.void_stock(self.get_object())
        self.log("Voided", entry)
        return Response(self.get_serializer(entry).data)


class EquipmentViewSet(FullRecords):
    model, serializer_class = Equipment, s.EquipmentSerializer
    search = ("name", "note")
    read_roles = FRONT_DESK


class StaffViewSet(GymRecords, mixins.ListModelMixin, mixins.CreateModelMixin, mixins.UpdateModelMixin):
    # Accounts are switched off, not deleted, so the activity log keeps its names.
    model, serializer_class = Staff, s.StaffSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]
    read_roles = write_roles = {OWNER}

    def get_queryset(self):
        return super().get_queryset().select_related("user").order_by("user__first_name")

    def perform_update(self, serializer):
        super().perform_update(serializer)
        if serializer.instance.user_id == self.request.user.id:
            update_session_auth_hash(self.request._request, serializer.instance.user)


class AuditViewSet(GymRecords, mixins.ListModelMixin):
    model, serializer_class = AuditLog, s.AuditSerializer
    search = ("action", "target", "user__first_name")
    read_roles = MANAGEMENT

    def get_queryset(self):
        return super().get_queryset().select_related("user")


# --- Overviews --------------------------------------------------------------

class DashboardView(APIView):
    read_roles = EVERYONE

    def get(self, request):
        return Response(stats.dashboard_data(request.gym, with_finance=request.role in MANAGEMENT))


class AlertsView(APIView):
    read_roles = EVERYONE

    def get(self, request):
        counts = stats.renewals(request.gym)
        alerts = []
        if counts["overdue"]:
            alerts.append({"id": "overdue", "title": f"{counts['overdue']} memberships are overdue", "page": "Members", "params": {"status": "overdue"}})
        if counts["due"]:
            alerts.append({"id": "due", "title": f"{counts['due']} memberships are due for renewal this week", "page": "Members", "params": {"status": "due"}})
        for batch in stats.full_batches(request.gym)[:5]:
            alerts.append({"id": f"batch-{batch.id}", "title": f"{batch.name} is full", "page": "Training"})
        today = request.gym.today()
        if request.role in FRONT_DESK:
            low = stats.low_stock(request.gym).count()
            if low:
                alerts.append({"id": "stock", "title": f"{low} product{' is' if low == 1 else 's are'} low in stock", "page": "Inventory", "params": {"status": "low"}})
        if request.role in MANAGEMENT:
            waiting = Leave.objects.filter(gym=request.gym, status=Leave.Status.PENDING).count()
            if waiting:
                alerts.append({"id": "leave", "title": f"{waiting} leave request{' is' if waiting == 1 else 's are'} waiting", "page": "HR & Payroll", "params": {"tab": "Leave"}})
            service = Equipment.objects.filter(gym=request.gym, service_due_on__lte=today).count()
            if service:
                alerts.append({"id": "service", "title": f"{service} equipment item{' is' if service == 1 else 's are'} due for service", "page": "Inventory", "params": {"tab": "Equipment"}})
        return Response(alerts)


class GymView(APIView):
    read_roles = EVERYONE
    write_roles = {OWNER}

    def get(self, request):
        return Response(s.GymSerializer(request.gym).data)

    def patch(self, request):
        serializer = s.GymSerializer(request.gym, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        services.log(request, "Changed settings", request.gym)
        return Response(serializer.data)


def report_period(request):
    today = request.gym.today()
    try:
        start = date.fromisoformat(request.query_params.get("from") or today.replace(day=1).isoformat())
        end = date.fromisoformat(request.query_params.get("to") or today.isoformat())
    except ValueError:
        raise ValidationError("Enter dates as YYYY-MM-DD.")
    if start > end:
        raise ValidationError("The start date must be before the end date.")
    return start, end


class ReportView(APIView):
    read_roles = MANAGEMENT

    def get(self, request):
        gym, period = request.gym, report_period(request)
        payments = gym.payments.filter(voided_at=None, paid_on__range=period).order_by()
        expenses = gym.expenses.filter(spent_on__range=period).order_by()

        def split(records, field, choices):
            totals = dict(records.values_list(field).annotate(total=Sum("amount")))
            return [{"label": label, "total": totals[key]} for key, label in choices if key in totals]

        def by_month(records, field):
            return dict(records.annotate(m=TruncMonth(field)).values_list("m").annotate(total=Sum("amount")))

        sales = stats.sales(gym).filter(day__range=period).order_by()
        coached = stats.training_sales(gym).filter(paid_on__range=period).order_by()
        spent, income, methods = by_month(expenses, "spent_on"), {}, {}
        sources = split(payments, "member__plan__tier", Plan.Tier.choices)
        for label, records, field in ((None, payments, "paid_on"), ("Personal training", coached, "paid_on"), ("Product sales", sales, "day")):
            months = by_month(records, field)
            for month, total in months.items():
                income[month] = income.get(month, 0) + total
            for row in split(records, "method", Payment.Method.choices):
                methods[row["label"]] = methods.get(row["label"], 0) + row["total"]
            if label and months:
                sources.append({"label": label, "total": sum(months.values())})
        return Response({
            "from": period[0], "to": period[1],
            "income": sum(income.values()), "expense": sum(spent.values()),
            "months": [{"month": m, "income": income.get(m, 0), "expense": spent.get(m, 0)}
                       for m in sorted(income.keys() | spent.keys())],
            "bySource": sources,
            "byMethod": [{"label": label, "total": total} for label, total in methods.items()],
            "byCategory": split(expenses, "category", Expense.Category.choices),
            "joined": gym.members.filter(joined_on__range=period).count(),
            "left": gym.members.filter(left_on__range=period).count(),
            "visits": CheckIn.objects.filter(member__gym=gym, checked_in_at__date__range=period).count(),
        })


class Echo:
    def write(self, value):
        return value


def safe_cell(value):
    # Spreadsheets run cells that start like a formula, so those get a leading quote.
    text = "" if value is None else str(value)
    return f"'{text}" if text[:1] in ("=", "+", "-", "@", "\t", "\r") else text


class ExportView(APIView):
    read_roles = MANAGEMENT

    def get(self, request, kind):
        gym = request.gym
        if kind == "members":
            fields = ["name", "email", "phone", "gender", "date_of_birth", "address", "emergency_name", "emergency_phone", "plan__tier", "joined_on", "left_on", "paid_until"]
            records = gym.members.all()
        else:
            period = report_period(request)
            if kind == "payments":
                fields = ["invoice_number", "paid_on", "member__name", "amount", "method", "months", "period_start", "period_end", "voided_at"]
                records = gym.payments.filter(paid_on__range=period)
            elif kind == "pt":
                fields = ["receipt_number", "paid_on", "member__name", "trainer__name", "sessions", "starts_on", "ends_on", "amount", "method", "voided_at"]
                records = gym.personaltrainings.filter(paid_on__range=period)
            elif kind == "sales":
                fields = ["day", "product__name", "quantity", "amount", "method", "voided_at"]
                records = StockEntry.objects.filter(gym=gym, kind=StockEntry.Kind.SALE, day__range=period)
            elif kind == "payroll":
                fields = ["run__month", "employee__name", "salary", "unpaid_days", "absence", "bonus", "deduction", "net", "run__paid_on"]
                records = Payslip.objects.filter(gym=gym, run__month__range=(period[0].replace(day=1), period[1]))
            else:
                fields = ["spent_on", "category", "amount", "note"]
                records = gym.expenses.filter(spent_on__range=period)
        services.log(request, "Exported", kind)
        writer = csv.writer(Echo())
        header = [f.replace("__", "_") for f in fields]
        rows = [header, *records.values_list(*fields)]
        response = StreamingHttpResponse((writer.writerow([safe_cell(c) for c in row]) for row in rows), content_type="text/csv; charset=utf-8")
        response["Content-Disposition"] = f'attachment; filename="{kind}-{gym.today()}.csv"'
        return response


class HealthView(APIView):
    """For uptime checks: answers only when the database does."""

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        # The version shows which commit a hosting platform is running.
        return Response({"status": "ok", "version": os.environ.get("RENDER_GIT_COMMIT", "")[:7]})
