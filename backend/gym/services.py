"""Actions that change several records together."""
from calendar import monthrange
from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Q, Sum
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import (
    Attendance, AuditLog, Batch, CheckIn, Expense, Gym, Leave, Member, Payment, PayrollRun, Payslip,
    PersonalTraining, Product, StockEntry, TrainingSession, add_months,
)


def log(request, action, target):
    AuditLog.objects.create(gym=request.gym, user=request.user, action=action, target=str(target)[:200])


@transaction.atomic
def record_payment(gym, member, user=None, months=1, amount=None, method=Payment.Method.CASH):
    # Row locks keep invoice numbers unique and stop two payments covering the same period.
    gym = Gym.objects.select_for_update().get(pk=gym.pk)
    member = Member.objects.select_for_update(of=["self"]).select_related("plan").get(pk=member.pk, gym=gym)
    if member.left_on:
        raise ValidationError({"member": "This membership has ended. Reactivate it first."})
    today = gym.today()
    start = max(member.paid_until or today, today)
    payment = Payment.objects.create(
        gym=gym, member=member, recorded_by=user, method=method, months=months,
        amount=member.plan.monthly_price * months if amount is None else amount,
        invoice_number=gym.next_invoice, paid_on=today,
        period_start=start, period_end=add_months(start, months),
    )
    member.paid_until = payment.period_end
    member.save(update_fields=["paid_until"])
    gym.next_invoice += 1
    gym.save(update_fields=["next_invoice"])
    return payment


@transaction.atomic
def record_personal_training(gym, member, user=None, **details):
    gym = Gym.objects.select_for_update().get(pk=gym.pk)
    if member.left_on:
        raise ValidationError({"member": "This membership has ended. Reactivate it first."})
    package = PersonalTraining.objects.create(
        gym=gym, member=member, recorded_by=user, receipt_number=gym.next_invoice, paid_on=gym.today(), **details)
    gym.next_invoice += 1
    gym.save(update_fields=["next_invoice"])
    return package


@transaction.atomic
def mark_session(package):
    package = PersonalTraining.objects.select_for_update().get(pk=package.pk)
    today = package.gym.today()
    if package.voided_at:
        raise ValidationError("This package is cancelled.")
    if not package.starts_on <= today <= package.ends_on:
        raise ValidationError("Today is outside this package's dates.")
    if package.done.count() >= package.sessions:
        raise ValidationError("All sessions in this package are used.")
    if package.done.filter(day=today).exists():
        raise ValidationError("Today's session is already marked.")
    return TrainingSession.objects.create(package=package, day=today)


@transaction.atomic
def cancel_personal_training(package):
    package = PersonalTraining.objects.select_for_update().get(pk=package.pk)
    if package.voided_at:
        raise ValidationError("This package is already cancelled.")
    if package.done.exists():
        raise ValidationError("Some sessions are already used, so it cannot be cancelled. Edit it and bring the last day forward instead.")
    package.voided_at = timezone.now()
    package.save(update_fields=["voided_at"])
    return package


@transaction.atomic
def void_payment(payment):
    payment = Payment.objects.select_for_update().get(pk=payment.pk)
    member = Member.objects.select_for_update().get(pk=payment.member_id)
    if payment.voided_at:
        raise ValidationError("This payment is already void.")
    if member.payments.filter(voided_at=None, period_start__gte=payment.period_end).exists():
        raise ValidationError("Void this member's later payments first.")
    payment.voided_at = timezone.now()
    payment.save(update_fields=["voided_at"])
    previous = member.payments.filter(voided_at=None).order_by("-period_end").first()
    member.paid_until = previous.period_end if previous else None
    member.save(update_fields=["paid_until"])
    return payment


@transaction.atomic
def check_in(gym, member):
    member = Member.objects.select_for_update().get(pk=member.pk, gym=gym)
    if member.left_on:
        raise ValidationError("This membership has ended.")
    if member.check_ins.filter(checked_in_at__date=gym.today()).exists():
        raise ValidationError(f"{member.name} has already checked in today.")
    return CheckIn.objects.create(member=member, checked_in_at=gym.now())


@transaction.atomic
def enrol(batch, member):
    batch = Batch.objects.select_for_update().get(pk=batch.pk)
    if member.left_on:
        raise ValidationError("This membership has ended.")
    if batch.members.filter(pk=member.pk).exists():
        raise ValidationError(f"{member.name} is already in this batch.")
    if batch.members.count() >= batch.capacity:
        raise ValidationError("This batch is full.")
    batch.members.add(member)


# --- Payroll ----------------------------------------------------------------

PAISA = Decimal("0.01")


def employed_in(gym, first, last):
    return gym.employees.filter(Q(joined_on=None) | Q(joined_on__lte=last), Q(left_on=None) | Q(left_on__gte=first))


def month_pay(employee, month):
    """Returns salary for the days employed, unpaid days, and the amount those days cost.

    A day marked present or half day counts as marked. Otherwise approved leave decides,
    and then an absence. Unmarked days count as worked.
    """
    length = monthrange(month.year, month.month)[1]
    first, last = month, month.replace(day=length)
    start, end = max(first, employee.joined_on or first), min(last, employee.left_on or last)
    marks = dict(employee.attendance.filter(day__range=(start, end)).values_list("day", "status"))
    leave = list(employee.leave.filter(status=Leave.Status.APPROVED, starts_on__lte=end, ends_on__gte=start))
    unpaid, day = Decimal(0), start
    while day <= end:
        mark = marks.get(day)
        away = [item.kind for item in leave if item.starts_on <= day <= item.ends_on]
        if mark == Attendance.Status.HALF:
            unpaid += Decimal("0.5")
        elif mark != Attendance.Status.PRESENT and (away == [Leave.Kind.UNPAID] or (mark and not away)):
            unpaid += 1
        day += timedelta(days=1)
    daily = employee.monthly_salary / length
    return (daily * ((end - start).days + 1)).quantize(PAISA), unpaid, (daily * unpaid).quantize(PAISA)


def locked_run(run):
    return PayrollRun.objects.select_for_update().get(pk=run.pk)


@transaction.atomic
def fill_payroll(run):
    """Works out a draft from salaries, attendance and leave. Bonuses, deductions and notes stay."""
    run = locked_run(run)
    if run.paid_on:
        raise ValidationError("This payroll is already paid.")
    last = add_months(run.month, 1) - timedelta(days=1)
    employees = list(employed_in(run.gym, run.month, last).filter(monthly_salary__gt=0))
    if not employees:
        raise ValidationError("Nobody with a salary worked here in this month. Add employees first.")
    run.payslips.exclude(employee__in=employees).delete()
    for employee in employees:
        salary, days, absence = month_pay(employee, run.month)
        slip = run.payslips.filter(employee=employee).first() or Payslip(gym=run.gym, run=run, employee=employee)
        slip.salary, slip.unpaid_days, slip.absence = salary, days, absence
        slip.save()
    return run


@transaction.atomic
def prepare_payroll(gym, month):
    if month > gym.today():
        raise ValidationError({"month": "This month has not started yet."})
    Gym.objects.select_for_update().get(pk=gym.pk)
    if PayrollRun.objects.filter(gym=gym, month=month).exists():
        raise ValidationError({"month": "There is already a payroll for this month."})
    return fill_payroll(PayrollRun.objects.create(gym=gym, month=month))


@transaction.atomic
def pay_payroll(run):
    run = locked_run(run)
    if run.paid_on:
        raise ValidationError("This payroll is already paid.")
    below = run.payslips.filter(net__lt=0).select_related("employee").first()
    if below:
        raise ValidationError(f"{below.employee}'s pay is below zero. Lower the deduction first.")
    run.paid_on = run.gym.today()
    run.expense = Expense.objects.create(
        gym=run.gym, category=Expense.Category.PAYROLL, amount=run.payslips.aggregate(t=Sum("net"))["t"] or 0,
        spent_on=run.paid_on, note=f"Payroll for {run}", automatic=True,
    )
    run.save()
    return run


@transaction.atomic
def reopen_payroll(run):
    run = locked_run(run)
    if not run.paid_on:
        raise ValidationError("This payroll is still a draft.")
    expense, run.paid_on, run.expense = run.expense, None, None
    run.save()
    if expense:
        expense.delete()
    return run


# --- Stock ------------------------------------------------------------------

@transaction.atomic
def record_stock(gym, product, kind, quantity, user=None, amount=None, method="", note=""):
    """quantity is the number sold or bought. For a correction it is the number counted on the shelf."""
    product = Product.objects.select_for_update().get(pk=product.pk, gym=gym)
    today, expense = gym.today(), None
    if kind == StockEntry.Kind.CORRECTION:
        change, amount, method = quantity - product.quantity, 0, ""
        if not change:
            raise ValidationError({"quantity": "The stock is already at this number."})
    elif quantity < 1:
        raise ValidationError({"quantity": "Enter at least 1."})
    elif kind == StockEntry.Kind.SALE:
        if quantity > product.quantity:
            raise ValidationError({"quantity": f"Only {product.quantity} left in stock."})
        change, method = -quantity, method or Payment.Method.CASH
        amount = product.price * quantity if amount is None else amount
    else:
        if amount is None:
            raise ValidationError({"amount": "Enter what you paid."})
        change = quantity
        if amount:
            expense = Expense.objects.create(
                gym=gym, category=Expense.Category.STOCK, amount=amount, spent_on=today,
                note=f"{quantity} x {product}"[:200], automatic=True,
            )
    product.quantity += change
    product.save(update_fields=["quantity"])
    return StockEntry.objects.create(
        gym=gym, product=product, kind=kind, quantity=change, amount=amount, method=method,
        day=today, note=note, recorded_by=user, expense=expense,
    )


@transaction.atomic
def void_stock(entry):
    product = Product.objects.select_for_update().get(pk=entry.product_id)
    entry = StockEntry.objects.select_for_update().get(pk=entry.pk)
    if entry.voided_at:
        raise ValidationError("This entry is already void.")
    if product.quantity < entry.quantity:
        raise ValidationError("Some of this stock has already been sold, so it cannot be voided. Use a correction.")
    product.quantity -= entry.quantity
    product.save(update_fields=["quantity"])
    expense, entry.expense, entry.voided_at = entry.expense, None, timezone.now()
    entry.save(update_fields=["expense", "voided_at"])
    if expense:
        expense.delete()
    return entry
