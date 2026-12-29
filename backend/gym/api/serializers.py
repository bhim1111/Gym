from datetime import timedelta

from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from ..models import (
    AuditLog, Batch, DietChart, Employee, Equipment, Expense, Gym, Leave, Member, Payment, PayrollRun, Payslip,
    PersonalTraining, Plan, Product, Staff, StockEntry, WorkoutRoutine,
)

User = get_user_model()


class OwnGymField(serializers.PrimaryKeyRelatedField):
    """Only accepts records of the signed-in user's gym."""

    def get_queryset(self):
        return super().get_queryset().filter(gym=self.context["request"].gym)


def own(model, **kwargs):
    return OwnGymField(queryset=model.objects.all(), **kwargs)


class PlanSerializer(serializers.ModelSerializer):
    label = serializers.CharField(source="get_tier_display", read_only=True)

    class Meta:
        model = Plan
        fields = ["id", "tier", "label", "monthly_price", "target_members"]

    def validate_tier(self, tier):
        same = Plan.objects.filter(gym=self.context["request"].gym, tier=tier)
        if self.instance:
            same = same.exclude(pk=self.instance.pk)
        if same.exists():
            raise serializers.ValidationError("This tier already has a plan.")
        return tier


class TrainerSerializer(serializers.ModelSerializer):
    """What every role may see: no salary or contact details."""

    class Meta:
        model = Employee
        fields = ["id", "name", "speciality"]


class EmployeeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Employee
        fields = ["id", "name", "job", "speciality", "phone", "email", "monthly_salary", "joined_on", "left_on"]

    def validate(self, data):
        joined = data.get("joined_on", getattr(self.instance, "joined_on", None))
        left = data.get("left_on", getattr(self.instance, "left_on", None))
        if joined and left and left < joined:
            raise serializers.ValidationError({"left_on": "The last day cannot be before the first day."})
        return data


class WorkoutSerializer(serializers.ModelSerializer):
    member_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = WorkoutRoutine
        fields = ["id", "name", "goal", "level", "exercises", "member_count"]


class DietSerializer(serializers.ModelSerializer):
    member_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = DietChart
        fields = ["id", "name", "goal", "daily_calories", "meals", "member_count"]


class FirstPaymentSerializer(serializers.Serializer):
    months = serializers.IntegerField(min_value=1, max_value=24)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False)
    method = serializers.ChoiceField(Payment.Method.choices)


class MemberSerializer(serializers.ModelSerializer):
    plan = own(Plan)
    workout = own(WorkoutRoutine, required=False, allow_null=True)
    diet = own(DietChart, required=False, allow_null=True)
    joined_on = serializers.DateField(required=False)
    plan_name = serializers.CharField(source="plan.get_tier_display", read_only=True)
    monthly_price = serializers.DecimalField(source="plan.monthly_price", max_digits=12, decimal_places=2, read_only=True)
    status = serializers.SerializerMethodField()
    # Only when joining. Later payments are made under payments.
    first_payment = FirstPaymentSerializer(write_only=True, required=False, allow_null=True)

    class Meta:
        model = Member
        fields = ["id", "name", "email", "phone", "gender", "date_of_birth", "address", "emergency_name", "emergency_phone",
                  "goal", "health_notes", "first_payment", "plan", "plan_name", "monthly_price", "joined_on", "left_on",
                  "paid_until", "workout", "diet", "notes", "status"]
        read_only_fields = ["left_on", "paid_until"]

    def get_status(self, member):
        today = self.context["request"].gym.today()
        if member.left_on:
            return "left"
        if member.paid_until is None or member.paid_until < today:
            return "overdue"
        return "due" if member.paid_until <= today + timedelta(days=7) else "active"

    def validate_email(self, email):
        email = email.lower()
        same = Member.objects.filter(gym=self.context["request"].gym, email=email)
        if self.instance:
            same = same.exclude(pk=self.instance.pk)
        if email and same.exists():
            raise serializers.ValidationError("Another member already uses this email.")
        return email

    def validate(self, data):
        if self.instance:
            data.pop("first_payment", None)
        return data

    def validate_date_of_birth(self, day):
        if day and not self.context["request"].gym.today().year - 110 <= day.year <= self.context["request"].gym.today().year - 3:
            raise serializers.ValidationError("Check the year of birth.")
        return day

    def validate_joined_on(self, day):
        if day > self.context["request"].gym.today():
            raise serializers.ValidationError("The joining date cannot be in the future.")
        if self.instance and self.instance.left_on and day > self.instance.left_on:
            raise serializers.ValidationError("The joining date cannot be after the leaving date.")
        return day


class BatchSerializer(serializers.ModelSerializer):
    trainer = own(Employee, required=False, allow_null=True)
    trainer_name = serializers.CharField(source="trainer.name", read_only=True, default="")
    member_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Batch
        fields = ["id", "name", "trainer", "trainer_name", "days", "starts_at", "ends_at", "capacity", "member_count"]

    def validate(self, data):
        starts = data.get("starts_at", getattr(self.instance, "starts_at", None))
        ends = data.get("ends_at", getattr(self.instance, "ends_at", None))
        if starts and ends and ends <= starts:
            raise serializers.ValidationError({"ends_at": "The batch must end after it starts."})
        if self.instance and data.get("capacity", self.instance.capacity) < self.instance.members.count():
            raise serializers.ValidationError({"capacity": "More members than this are already in the batch."})
        return data


class PaymentSerializer(serializers.ModelSerializer):
    member = own(Member)
    member_name = serializers.CharField(source="member.name", read_only=True)
    recorded_by = serializers.SerializerMethodField()
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False)

    class Meta:
        model = Payment
        fields = ["id", "invoice_number", "member", "member_name", "amount", "method", "months", "period_start",
                  "period_end", "paid_on", "recorded_by", "voided_at"]
        read_only_fields = ["invoice_number", "period_start", "period_end", "paid_on", "voided_at"]

    def get_recorded_by(self, payment):
        user = payment.recorded_by
        return (user.get_full_name() or user.username) if user else ""


class PtSerializer(serializers.ModelSerializer):
    FIXED = ["member", "sessions", "starts_on", "amount", "method"]  # agreed and paid for, so not changed later

    member = own(Member)
    trainer = own(Employee)
    member_name = serializers.CharField(source="member.name", read_only=True)
    member_phone = serializers.CharField(source="member.phone", read_only=True)
    member_health = serializers.CharField(source="member.health_notes", read_only=True)
    trainer_name = serializers.CharField(source="trainer.name", read_only=True)
    session_days = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()

    class Meta:
        model = PersonalTraining
        fields = ["id", "receipt_number", "member", "member_name", "member_phone", "member_health", "trainer", "trainer_name", "goal",
                  "level", "preferred_time", "sessions", "session_days", "starts_on", "ends_on", "amount", "method", "paid_on", "note", "status"]
        read_only_fields = ["receipt_number", "paid_on"]

    def get_session_days(self, package):
        return [done.day for done in package.done.all()]

    def get_status(self, package):
        if package.voided_at:
            return "cancelled"
        if len(package.done.all()) >= package.sessions:
            return "finished"
        return "expired" if package.ends_on < self.context["request"].gym.today() else "active"

    def to_representation(self, package):
        data = super().to_representation(package)
        if self.context["request"].role == Staff.Role.TRAINER:  # trainers do not see money
            del data["amount"], data["method"]
        return data

    def validate(self, data):
        if self.instance:
            for name in self.FIXED:
                data.pop(name, None)
        starts = data.get("starts_on", getattr(self.instance, "starts_on", None))
        if data.get("ends_on", starts) < starts:
            raise serializers.ValidationError({"ends_on": "The last day cannot be before the first day."})
        trainer = data.get("trainer")
        if trainer and trainer.left_on and trainer.left_on < self.context["request"].gym.today():
            raise serializers.ValidationError({"trainer": "This person no longer works here."})
        return data


class ExpenseSerializer(serializers.ModelSerializer):
    class Meta:
        model = Expense
        fields = ["id", "category", "amount", "spent_on", "note", "automatic"]
        read_only_fields = ["automatic"]


class LeaveSerializer(serializers.ModelSerializer):
    employee = own(Employee)
    employee_name = serializers.CharField(source="employee.name", read_only=True)

    class Meta:
        model = Leave
        fields = ["id", "employee", "employee_name", "kind", "starts_on", "ends_on", "reason", "status"]
        read_only_fields = ["status"]

    def validate(self, data):
        def value(name):
            return data.get(name, getattr(self.instance, name, None))

        if value("ends_on") < value("starts_on"):
            raise serializers.ValidationError({"ends_on": "The last day cannot be before the first day."})
        same = Leave.objects.filter(employee=value("employee"), starts_on__lte=value("ends_on"), ends_on__gte=value("starts_on"))
        if same.exclude(status=Leave.Status.REJECTED).exclude(pk=getattr(self.instance, "pk", None)).exists():
            raise serializers.ValidationError({"starts_on": "This person already has leave in these days."})
        return data


class PayrollSerializer(serializers.ModelSerializer):
    people = serializers.IntegerField(read_only=True)
    total = serializers.DecimalField(max_digits=14, decimal_places=2, read_only=True)

    class Meta:
        model = PayrollRun
        fields = ["id", "month", "paid_on", "people", "total"]
        read_only_fields = ["paid_on"]

    def validate_month(self, day):
        return day.replace(day=1)


class PayslipSerializer(serializers.ModelSerializer):
    employee_name = serializers.CharField(source="employee.name", read_only=True)
    job = serializers.CharField(source="employee.get_job_display", read_only=True)

    class Meta:
        model = Payslip
        fields = ["id", "employee_name", "job", "salary", "unpaid_days", "absence", "bonus", "deduction", "net", "note"]
        read_only_fields = ["salary", "unpaid_days", "absence", "net"]

    def validate(self, data):
        slip = self.instance
        if slip.salary - slip.absence + data.get("bonus", slip.bonus) - data.get("deduction", slip.deduction) < 0:
            raise serializers.ValidationError({"deduction": "This would take the pay below zero."})
        return data


class ProductSerializer(serializers.ModelSerializer):
    # Only for a new product. After that, stock changes through stock entries.
    opening_stock = serializers.IntegerField(write_only=True, required=False, min_value=0, max_value=1_000_000)

    class Meta:
        model = Product
        fields = ["id", "name", "price", "quantity", "opening_stock", "low_stock_at", "is_active"]
        read_only_fields = ["quantity"]

    def validate(self, data):
        if self.instance:
            data.pop("opening_stock", None)
        return data


class StockSerializer(serializers.ModelSerializer):
    product = own(Product)
    product_name = serializers.CharField(source="product.name", read_only=True)
    quantity = serializers.IntegerField(min_value=0, max_value=1_000_000)
    amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=0, required=False)

    class Meta:
        model = StockEntry
        fields = ["id", "product", "product_name", "kind", "quantity", "amount", "method", "day", "note", "voided_at"]
        read_only_fields = ["day", "voided_at"]


class EquipmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Equipment
        fields = ["id", "name", "quantity", "condition", "bought_on", "service_due_on", "note"]


class GymSerializer(serializers.ModelSerializer):
    class Meta:
        model = Gym
        fields = ["name", "tagline", "email", "phone", "address", "timezone"]


class AuditSerializer(serializers.ModelSerializer):
    user = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = ["id", "user", "action", "target", "created_at"]

    def get_user(self, entry):
        return (entry.user.get_full_name() or entry.user.username) if entry.user else "Deleted user"


def check_password(password, user=None):
    try:
        validate_password(password, user)
    except DjangoValidationError as error:
        raise serializers.ValidationError(error.messages)
    return password


class StaffSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="user.first_name", max_length=150)
    email = serializers.EmailField(source="user.email", max_length=150)
    is_active = serializers.BooleanField(source="user.is_active", required=False)
    password = serializers.CharField(write_only=True, required=False, allow_blank=True, trim_whitespace=False)

    class Meta:
        model = Staff
        fields = ["id", "name", "email", "role", "is_active", "password"]

    def validate_email(self, email):
        email = email.lower()  # doubles as the login name
        same = User.objects.filter(username__iexact=email)
        if self.instance:
            same = same.exclude(pk=self.instance.user_id)
        if same.exists():
            raise serializers.ValidationError("This email already has an account.")
        return email

    def validate(self, data):
        password = data.get("password")
        if not self.instance and not password:
            raise serializers.ValidationError({"password": "Set a first password."})
        if password:
            user = User(first_name=data.get("user", {}).get("first_name", ""), email=data.get("user", {}).get("email", ""))
            try:
                check_password(password, user)
            except serializers.ValidationError as error:
                raise serializers.ValidationError({"password": error.detail})
        if self.instance and self.instance.user_id == self.context["request"].user.id:
            if data.get("role", self.instance.role) != self.instance.role or not data.get("user", {}).get("is_active", True):
                raise serializers.ValidationError("You cannot change your own role or switch off your own account.")
        return data

    @transaction.atomic
    def create(self, data):
        fields = data["user"]
        user = User.objects.create_user(fields["email"], fields["email"], data["password"], first_name=fields["first_name"])
        return Staff.objects.create(user=user, gym=data["gym"], role=data["role"])

    @transaction.atomic
    def update(self, staff, data):
        user = staff.user
        for field, value in data.get("user", {}).items():
            setattr(user, field, value)
        if "email" in data.get("user", {}):
            user.username = user.email
        if data.get("password"):
            user.set_password(data["password"])
        user.save()
        staff.role = data.get("role", staff.role)
        staff.save()
        return staff
