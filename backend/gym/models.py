from calendar import monthrange
from datetime import datetime
from zoneinfo import ZoneInfo, available_timezones

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import F, Q
from django.utils import timezone


def add_months(day, months):
    index = day.year * 12 + day.month - 1 + months
    year, month = index // 12, index % 12 + 1
    return day.replace(year=year, month=month, day=min(day.day, monthrange(year, month)[1]))


def validate_timezone(value):
    if value not in available_timezones():
        raise ValidationError("Enter a valid time zone, such as Asia/Kathmandu.")


def validate_weekdays(value):
    if not isinstance(value, list) or not value or len(set(map(str, value))) != len(value):
        raise ValidationError("Choose at least one day.")
    if any(type(day) is not int or not 0 <= day <= 6 for day in value):
        raise ValidationError("Days run from 0 (Monday) to 6 (Sunday).")


# All amounts are in Nepalese rupees.
money = {"max_digits": 12, "decimal_places": 2, "validators": [MinValueValidator(0)]}


class Gym(models.Model):
    """One customer. Every other record belongs to exactly one gym."""

    class Subscription(models.TextChoices):
        BASIC = "basic", "Basic"
        PRO = "pro", "Pro"

    name = models.CharField(max_length=120)
    tagline = models.CharField(max_length=120, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=30, blank=True)
    address = models.CharField(max_length=250, blank=True)
    timezone = models.CharField(max_length=50, default="Asia/Kathmandu", validators=[validate_timezone])

    # What the gym pays you, the vendor. Managed in /admin/ only.
    is_active = models.BooleanField(default=True, help_text="Turn off to block every login for this gym.")
    subscription = models.CharField(max_length=10, choices=Subscription.choices, default=Subscription.BASIC)
    subscription_ends_on = models.DateField(null=True, blank=True, help_text="After this day the gym becomes read-only. Empty means no limit.")
    demo_date = models.DateField(null=True, blank=True, help_text="Demo gyms only: the day the app treats as today.")
    next_invoice = models.PositiveIntegerField(default=1, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    def now(self):
        now = timezone.now().astimezone(ZoneInfo(self.timezone))
        if self.demo_date:
            now = datetime.combine(self.demo_date, now.time(), tzinfo=now.tzinfo)
        return now

    def today(self):
        return self.now().date()

    def read_only(self):
        return self.subscription_ends_on is not None and self.today() > self.subscription_ends_on


class GymOwned(models.Model):
    gym = models.ForeignKey(Gym, on_delete=models.PROTECT, related_name="%(class)ss")

    class Meta:
        abstract = True


class Staff(GymOwned):
    class Role(models.TextChoices):
        OWNER = "owner", "Owner"
        MANAGER = "manager", "Manager"
        RECEPTION = "reception", "Reception"
        TRAINER = "trainer", "Trainer"

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="staff")
    role = models.CharField(max_length=10, choices=Role.choices)

    class Meta:
        verbose_name_plural = "staff"

    def __str__(self):
        return f"{self.user.get_full_name() or self.user.username} ({self.get_role_display()})"


class Plan(GymOwned):
    class Tier(models.TextChoices):
        GOLD = "gold", "Gold"
        SILVER = "silver", "Silver"
        PLATINUM = "platinum", "Platinum"

    tier = models.CharField(max_length=20, choices=Tier.choices)
    monthly_price = models.DecimalField(**money)
    target_members = models.PositiveIntegerField(help_text="Member goal for the year.")

    class Meta:
        ordering = ["id"]
        constraints = [models.UniqueConstraint(fields=["gym", "tier"], name="one_plan_per_tier")]

    def __str__(self):
        return self.get_tier_display()


class Employee(GymOwned):
    """Someone on the payroll. Logins are separate: see Staff."""

    class Job(models.TextChoices):
        TRAINER = "trainer", "Trainer"
        MANAGER = "manager", "Manager"
        RECEPTION = "reception", "Reception"
        CLEANER = "cleaner", "Cleaner"
        OTHER = "other", "Other"

    name = models.CharField(max_length=120)
    job = models.CharField(max_length=10, choices=Job.choices, default=Job.TRAINER)
    speciality = models.CharField(max_length=120, blank=True)
    phone = models.CharField(max_length=30, blank=True)
    email = models.EmailField(blank=True)
    monthly_salary = models.DecimalField(**money, default=0)
    joined_on = models.DateField(null=True, blank=True)
    left_on = models.DateField(null=True, blank=True, help_text="Last working day. Leave empty while they work here.")

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(left_on__isnull=True) | Q(joined_on__isnull=True) | Q(left_on__gte=F("joined_on")),
                name="employee_left_after_joining",
                violation_error_message="The last day cannot be before the first day.",
            )
        ]

    def __str__(self):
        return self.name


class WorkoutRoutine(GymOwned):
    class Level(models.TextChoices):
        BEGINNER = "beginner", "Beginner"
        INTERMEDIATE = "intermediate", "Intermediate"
        ADVANCED = "advanced", "Advanced"

    name = models.CharField(max_length=120)
    goal = models.CharField(max_length=120, blank=True)
    level = models.CharField(max_length=15, choices=Level.choices, default=Level.BEGINNER)
    exercises = models.TextField(help_text="One exercise per line, with sets and repetitions.")

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class DietChart(GymOwned):
    name = models.CharField(max_length=120)
    goal = models.CharField(max_length=120, blank=True)
    daily_calories = models.PositiveIntegerField(validators=[MinValueValidator(800), MaxValueValidator(8000)])
    meals = models.TextField(help_text="One meal per line.")

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Member(GymOwned):
    class Gender(models.TextChoices):
        FEMALE = "female", "Female"
        MALE = "male", "Male"
        OTHER = "other", "Other"

    name = models.CharField(max_length=120)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=30, blank=True)
    gender = models.CharField(max_length=10, choices=Gender.choices, blank=True)
    date_of_birth = models.DateField(null=True, blank=True)
    address = models.CharField(max_length=200, blank=True)
    emergency_name = models.CharField(max_length=120, blank=True)
    emergency_phone = models.CharField(max_length=30, blank=True)
    goal = models.CharField(max_length=120, blank=True)
    health_notes = models.TextField(blank=True, help_text="Injuries, conditions or medicine a trainer should know about.")
    plan = models.ForeignKey(Plan, on_delete=models.PROTECT, related_name="members")
    joined_on = models.DateField(db_index=True)
    left_on = models.DateField(null=True, blank=True, db_index=True, help_text="Leave empty while the member is active.")
    paid_until = models.DateField(null=True, blank=True, db_index=True, help_text="Set by payments. Empty until the first payment.")
    workout = models.ForeignKey(WorkoutRoutine, on_delete=models.SET_NULL, null=True, blank=True, related_name="members")
    diet = models.ForeignKey(DietChart, on_delete=models.SET_NULL, null=True, blank=True, related_name="members")
    notes = models.TextField(blank=True)

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(left_on__isnull=True) | Q(left_on__gte=F("joined_on")),
                name="member_left_after_joining",
                violation_error_message="The leaving date cannot be before the joining date.",
            ),
            models.UniqueConstraint(fields=["gym", "email"], condition=~Q(email=""), name="one_member_per_email"),
        ]

    def __str__(self):
        return self.name


class Batch(GymOwned):
    name = models.CharField(max_length=120)
    trainer = models.ForeignKey(Employee, on_delete=models.SET_NULL, null=True, blank=True, related_name="batches")
    days = models.JSONField(default=list, validators=[validate_weekdays], help_text="Weekdays, 0 (Monday) to 6 (Sunday).")
    starts_at = models.TimeField()
    ends_at = models.TimeField()
    capacity = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    members = models.ManyToManyField(Member, blank=True, related_name="batches")

    class Meta:
        ordering = ["starts_at", "name"]
        verbose_name_plural = "batches"
        constraints = [
            models.CheckConstraint(
                condition=Q(ends_at__gt=F("starts_at")),
                name="batch_ends_after_start",
                violation_error_message="The batch must end after it starts.",
            )
        ]

    def __str__(self):
        return self.name


class CheckIn(models.Model):
    member = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="check_ins")
    checked_in_at = models.DateTimeField(db_index=True)

    class Meta:
        ordering = ["-checked_in_at"]

    def __str__(self):
        return f"{self.member}, {timezone.localtime(self.checked_in_at):%d %b %Y %H:%M}"


class Payment(GymOwned):
    """A receipt. Never edited or deleted: a mistake is voided and entered again."""

    class Method(models.TextChoices):
        CASH = "cash", "Cash"
        CARD = "card", "Card"
        BANK = "bank", "Bank transfer"
        WALLET = "wallet", "Mobile wallet"

    member = models.ForeignKey(Member, on_delete=models.PROTECT, related_name="payments")
    invoice_number = models.PositiveIntegerField()
    amount = models.DecimalField(**money)
    method = models.CharField(max_length=10, choices=Method.choices, default=Method.CASH)
    months = models.PositiveSmallIntegerField(default=1, validators=[MinValueValidator(1), MaxValueValidator(24)])
    period_start = models.DateField()
    period_end = models.DateField()
    paid_on = models.DateField(db_index=True)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    voided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-paid_on", "-id"]
        constraints = [models.UniqueConstraint(fields=["gym", "invoice_number"], name="one_payment_per_invoice")]

    def __str__(self):
        return f"Invoice {self.invoice_number}, {self.amount}"


class PersonalTraining(GymOwned):
    """A paid package of one-to-one sessions with a trainer."""

    class Level(models.TextChoices):
        BEGINNER = "beginner", "Beginner"
        INTERMEDIATE = "intermediate", "Intermediate"
        ADVANCED = "advanced", "Advanced"

    member = models.ForeignKey(Member, on_delete=models.PROTECT, related_name="personal_training")
    trainer = models.ForeignKey(Employee, on_delete=models.PROTECT, related_name="personal_training")
    receipt_number = models.PositiveIntegerField(help_text="Shares one number series with membership invoices.")
    goal = models.CharField(max_length=120, blank=True)
    level = models.CharField(max_length=12, choices=Level.choices, default=Level.BEGINNER)
    preferred_time = models.CharField(max_length=60, blank=True)
    sessions = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(200)])
    starts_on = models.DateField()
    ends_on = models.DateField()
    amount = models.DecimalField(**money)
    method = models.CharField(max_length=10, choices=Payment.Method.choices, default=Payment.Method.CASH)
    paid_on = models.DateField(db_index=True)
    note = models.CharField(max_length=200, blank=True)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    voided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-paid_on", "-id"]
        verbose_name = verbose_name_plural = "personal training"
        constraints = [
            models.UniqueConstraint(fields=["gym", "receipt_number"], name="one_pt_per_receipt"),
            models.CheckConstraint(
                condition=Q(ends_on__gte=F("starts_on")), name="pt_ends_after_start",
                violation_error_message="The last day cannot be before the first day.",
            ),
        ]

    def __str__(self):
        return f"{self.sessions} sessions for {self.member}"


class TrainingSession(models.Model):
    package = models.ForeignKey(PersonalTraining, on_delete=models.CASCADE, related_name="done")
    day = models.DateField()

    class Meta:
        ordering = ["day"]
        constraints = [models.UniqueConstraint(fields=["package", "day"], name="one_session_per_day")]

    def __str__(self):
        return f"{self.package}, {self.day}"


class Expense(GymOwned):
    class Category(models.TextChoices):
        PAYROLL = "payroll", "Payroll"
        RENT = "rent", "Rent"
        UPKEEP = "upkeep", "Upkeep"
        STOCK = "stock", "Stock"
        OTHER = "other", "Other"

    category = models.CharField(max_length=20, choices=Category.choices)
    amount = models.DecimalField(**money)
    spent_on = models.DateField(db_index=True)
    note = models.CharField(max_length=200, blank=True)
    automatic = models.BooleanField(default=False, editable=False, help_text="Made by payroll or a stock purchase.")

    class Meta:
        ordering = ["-spent_on", "-id"]

    def __str__(self):
        return f"{self.get_category_display()}, {self.amount}"


class Review(models.Model):
    member = models.ForeignKey(Member, on_delete=models.CASCADE, related_name="reviews")
    stars = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    comment = models.TextField(blank=True)
    created_on = models.DateField(db_index=True)

    class Meta:
        ordering = ["-created_on"]

    def __str__(self):
        return f"{self.stars} stars, {self.member}"


class Attendance(GymOwned):
    class Status(models.TextChoices):
        PRESENT = "present", "Present"
        HALF = "half", "Half day"
        ABSENT = "absent", "Absent"

    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="attendance")
    day = models.DateField()
    status = models.CharField(max_length=10, choices=Status.choices)

    class Meta:
        ordering = ["-day"]
        constraints = [models.UniqueConstraint(fields=["employee", "day"], name="one_attendance_per_day")]


class Leave(GymOwned):
    class Kind(models.TextChoices):
        PAID = "paid", "Paid leave"
        SICK = "sick", "Sick leave (paid)"
        UNPAID = "unpaid", "Unpaid leave"

    class Status(models.TextChoices):
        PENDING = "pending", "Waiting"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    employee = models.ForeignKey(Employee, on_delete=models.CASCADE, related_name="leave")
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.PAID)
    starts_on = models.DateField()
    ends_on = models.DateField()
    reason = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)

    class Meta:
        ordering = ["-starts_on", "-id"]
        verbose_name_plural = "leave"
        constraints = [
            models.CheckConstraint(
                condition=Q(ends_on__gte=F("starts_on")), name="leave_ends_after_start",
                violation_error_message="The last day cannot be before the first day.",
            )
        ]

    def __str__(self):
        return f"{self.employee}, {self.starts_on} to {self.ends_on}"


class PayrollRun(GymOwned):
    """One month's salaries. A draft can change. Paying it locks it and adds one expense."""

    month = models.DateField(help_text="The first day of the month.")
    paid_on = models.DateField(null=True, blank=True)
    expense = models.OneToOneField(Expense, on_delete=models.PROTECT, null=True, blank=True)

    class Meta:
        ordering = ["-month"]
        verbose_name = "payroll"
        constraints = [models.UniqueConstraint(fields=["gym", "month"], name="one_payroll_per_month")]

    def __str__(self):
        return f"{self.month:%B %Y}"


class Payslip(GymOwned):
    run = models.ForeignKey(PayrollRun, on_delete=models.CASCADE, related_name="payslips")
    employee = models.ForeignKey(Employee, on_delete=models.PROTECT, related_name="payslips")
    salary = models.DecimalField(**money, help_text="For the days employed this month.")
    unpaid_days = models.DecimalField(max_digits=4, decimal_places=1, default=0)
    absence = models.DecimalField(**money, help_text="Taken off for unpaid days.")
    bonus = models.DecimalField(**money, default=0)
    deduction = models.DecimalField(**money, default=0, help_text="Tax, SSF, advances and similar.")
    net = models.DecimalField(max_digits=12, decimal_places=2)
    note = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["employee__name", "id"]
        constraints = [models.UniqueConstraint(fields=["run", "employee"], name="one_payslip_per_employee")]

    def __str__(self):
        return f"{self.employee}, {self.run}"

    def save(self, *args, **kwargs):
        self.net = self.salary - self.absence + self.bonus - self.deduction
        super().save(*args, **kwargs)


class Product(GymOwned):
    name = models.CharField(max_length=120)
    price = models.DecimalField(**money)
    quantity = models.PositiveIntegerField(default=0, editable=False, help_text="Changed only by stock entries.")
    low_stock_at = models.PositiveIntegerField(default=5)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class StockEntry(GymOwned):
    """Every change in stock. Never edited: a mistake is voided and entered again."""

    class Kind(models.TextChoices):
        SALE = "sale", "Sale"
        PURCHASE = "purchase", "Purchase"
        CORRECTION = "correction", "Correction"

    product = models.ForeignKey(Product, on_delete=models.PROTECT, related_name="entries")
    kind = models.CharField(max_length=10, choices=Kind.choices)
    quantity = models.IntegerField(help_text="Change in stock: sales are negative.")
    amount = models.DecimalField(**money, default=0)
    method = models.CharField(max_length=10, choices=Payment.Method.choices, blank=True)
    day = models.DateField(db_index=True)
    note = models.CharField(max_length=200, blank=True)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    expense = models.OneToOneField(Expense, on_delete=models.SET_NULL, null=True, blank=True)
    voided_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-day", "-id"]
        verbose_name_plural = "stock entries"

    def __str__(self):
        return f"{self.get_kind_display()}: {abs(self.quantity)} x {self.product}"


class Equipment(GymOwned):
    class Condition(models.TextChoices):
        WORKING = "working", "Working"
        REPAIR = "repair", "Needs repair"
        BROKEN = "broken", "Out of order"

    name = models.CharField(max_length=120)
    quantity = models.PositiveIntegerField(default=1, validators=[MinValueValidator(1)])
    condition = models.CharField(max_length=10, choices=Condition.choices, default=Condition.WORKING)
    bought_on = models.DateField(null=True, blank=True)
    service_due_on = models.DateField(null=True, blank=True)
    note = models.CharField(max_length=200, blank=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "equipment"

    def __str__(self):
        return self.name


class AuditLog(GymOwned):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    action = models.CharField(max_length=60)
    target = models.CharField(max_length=200)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-id"]

    def __str__(self):
        return f"{self.action}: {self.target}"
