"""Turns the gym's records into the figures the dashboard shows."""
from calendar import monthrange
from datetime import date, timedelta

from django.db.models import Count, F, Q, Sum

from .models import Batch, CheckIn, Plan, Review, StockEntry

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

# Each slot ends before this hour. Anything later counts as evening.
SLOTS = [("early", 8), ("morning", 11), ("midday", 14), ("afternoon", 17), ("evening", 24)]


def month_end(year, month):
    return date(year, month, monthrange(year, month)[1])


def members_on(gym, day):
    """Active members per tier at the end of the given day."""
    active = Q(members__joined_on__lte=day) & (Q(members__left_on__isnull=True) | Q(members__left_on__gt=day))
    counts = dict.fromkeys(Plan.Tier.values, 0)  # tiers without a plan yet count as zero
    counts.update(gym.plans.annotate(active=Count("members", filter=active)).values_list("tier", "active"))
    return counts


def monthly_totals(records, field, year, today):
    rows = (
        records.filter(**{f"{field}__year": year, f"{field}__lte": today})
        .order_by()
        .values_list(f"{field}__month")
        .annotate(total=Sum("amount"))
    )
    return {month: float(total) for month, total in rows}


def attendance_on(gym, day):
    counts = dict.fromkeys((key for key, _ in SLOTS), 0)
    # The date and hour lookups use the gym's time zone, set by the middleware.
    hours = CheckIn.objects.filter(member__gym=gym, checked_in_at__date=day).order_by().values_list("checked_in_at__hour").annotate(n=Count("id"))
    for hour, n in hours:
        counts[next(key for key, end in SLOTS if hour < end)] += n
    return counts


def same_day_last_year(day):
    return day.replace(year=day.year - 1, day=min(day.day, monthrange(day.year - 1, day.month)[1]))


def joined_this_year(gym, day):
    return gym.members.filter(joined_on__range=(day.replace(month=1, day=1), day)).count()


def renewals(gym):
    """Active members whose payment has lapsed, and those due within a week."""
    today = gym.today()
    active = gym.members.filter(left_on=None)
    return {
        "overdue": active.filter(Q(paid_until__lt=today) | Q(paid_until=None)).count(),
        "due": active.filter(paid_until__range=(today, today + timedelta(days=7))).count(),
    }


def sales(gym):
    return StockEntry.objects.filter(gym=gym, kind=StockEntry.Kind.SALE, voided_at=None)


def training_sales(gym):
    return gym.personaltrainings.filter(voided_at=None)


def low_stock(gym):
    return gym.products.filter(is_active=True, quantity__lte=F("low_stock_at"))


def full_batches(gym):
    return Batch.objects.filter(gym=gym).annotate(n=Count("members")).filter(n__gte=F("capacity"))


def dashboard_data(gym, with_finance=True):
    today = gym.today()
    year = today.year
    quarter_start = date(year, 3 * ((today.month - 1) // 3) + 1, 1)
    baseline = month_end(year, 6) if today.month > 6 else month_end(year - 1, 12)

    income = monthly_totals(gym.payments.filter(voided_at=None), "paid_on", year, today)
    sold = monthly_totals(sales(gym), "day", year, today)
    coached = monthly_totals(training_sales(gym), "paid_on", year, today)
    expense = monthly_totals(gym.expenses, "spent_on", year, today)
    membership, finance = [], []
    for month, name in enumerate(MONTHS, start=1):
        if month > today.month:  # future months keep their place on the axis
            membership.append({"month": name})
            finance.append({"month": name})
            continue
        membership.append({"month": name, **members_on(gym, min(month_end(year, month), today))})
        finance.append({"month": name, "income": income.get(month, 0) + sold.get(month, 0) + coached.get(month, 0), "expense": expense.get(month, 0)})

    ratings = dict(
        Review.objects.filter(member__gym=gym, created_on__year=year, created_on__lte=today).order_by().values_list("stars").annotate(n=Count("id"))
    )
    return {
        "date": today.isoformat(),
        "targets": dict(gym.plans.values_list("tier", "target_members")),
        "membership": membership,
        "membersLastQuarter": sum(members_on(gym, quarter_start - timedelta(days=1)).values()),
        "baseline": {"label": f"{baseline:%B}", "members": members_on(gym, baseline)},
        "newMembers": {"current": joined_this_year(gym, today), "previous": joined_this_year(gym, same_day_last_year(today))},
        "attendance": attendance_on(gym, today),
        "visitorsLastWeek": CheckIn.objects.filter(member__gym=gym, checked_in_at__date=today - timedelta(days=7)).count(),
        "finance": finance if with_finance else None,
        "renewalsDue": renewals(gym)["due"],
        "ratings": [{"stars": stars, "count": ratings.get(stars, 0)} for stars in range(5, 0, -1)],
    }
