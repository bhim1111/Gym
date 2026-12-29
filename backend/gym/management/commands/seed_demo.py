"""Creates a demo gym with a believable year (2026), for trying the app and for sales."""
import random
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from gym.models import (
    Attendance, Batch, CheckIn, DietChart, Employee, Equipment, Expense, Gym, Leave, Member, Payment, PayrollRun, Payslip,
    PersonalTraining, Plan, Product, Review, StockEntry, TrainingSession, WorkoutRoutine, add_months,
)
from gym.stats import month_end

YEAR = 2026
DEMO_DAY = date(2026, 12, 29)

# tier: monthly price in rupees, yearly target, members at the end of 2025, then at each 2026 month end
TIERS = {
    "gold": (4000, 2600, 1610, [1640, 1690, 1660, 1735, 1770, 1750, 1800, 1875, 1890, 1940, 1985, 2050]),
    "silver": (2500, 3600, 2170, [2210, 2260, 2330, 2300, 2330, 2355, 2380, 2405, 2440, 2500, 2580, 2640]),
    "platinum": (7000, 1600, 910, [920, 940, 965, 990, 1000, 1005, 1040, 1080, 1104, 1130, 1165, 1200]),
}
CHURN = 20  # members per tier and month who leave and are replaced
JOINED_LAST_YEAR = 1784
EXPENSES = [13440000, 13160000, 13680000, 13560000, 14080000, 13880000, 14480000, 14760000, 14320000, 15040000, 15400000, 16080000]
RATINGS = {5: 660, 4: 324, 3: 132, 2: 48, 1: 36}
VISITS = {(5, 8): 120, (8, 11): 85, (11, 14): 65, (14, 17): 70, (17, 21): 160}
VISITS_LAST_WEEK = 475

FIRST = "Aarav Anita Ben Carla Daniel Elena Farah Grace Hugo Isha James Kiran Laura Mateo Nadia Omar Priya Rosa Sam Tara".split()
LAST = "Adams Basnet Costa Diaz Evans Gurung Hughes Ito Jones Khan Lama Moreno Novak Okafor Patel Rai Silva Thapa Walker Young".split()
METHODS = ["cash", "cash", "card", "wallet", "wallet", "bank"]

EMPLOYEES = [  # name, job, speciality, monthly salary in rupees. The first six lead the batches.
    ("Asha Gurung", "trainer", "Strength", 45000), ("Bikash Rai", "trainer", "Functional training", 42000),
    ("Sunita Lama", "trainer", "Yoga", 40000), ("Omkar Thapa", "trainer", "Boxing", 43000),
    ("Priya Rai", "trainer", "Zumba", 38000), ("Suman Basnet", "trainer", "Weight loss", 41000),
    ("Hari Adhikari", "manager", "", 65000), ("Rita Shah", "reception", "", 28000), ("Nabin Karki", "reception", "", 27000),
    ("Maya Tamang", "cleaner", "", 20000), ("Kiran Magar", "cleaner", "", 20000), ("Dipak Oli", "other", "Maintenance", 30000),
]
PERSONAL_TRAINING = [  # goal, level, time, sessions, price, started days ago, sessions done
    ("Lose 6 kg", "beginner", "6 to 7 AM", 12, 12000, 14, 7), ("Build muscle", "intermediate", "5 to 6 PM", 24, 22000, 20, 16),
    ("Back pain recovery", "beginner", "9 to 10 AM", 8, 9000, 9, 4), ("Marathon strength", "advanced", "6 to 7 AM", 12, 13000, 16, 12),
    ("General fitness", "beginner", "7 to 8 PM", 12, 12000, 3, 1),
]
PRODUCTS = [  # name, price, in stock, low at
    ("Protein shake", 350, 64, 20), ("Whey protein 1 kg", 4500, 12, 5), ("Water bottle", 600, 25, 10), ("Lifting gloves", 1200, 4, 5),
    ("Gym towel", 450, 30, 10), ("Energy bar", 180, 8, 15), ("Shaker cup", 550, 18, 8),
]
EQUIPMENT = [  # name, how many, condition, days until service
    ("Treadmill", 12, "working", 40), ("Spin bike", 15, "working", 25), ("Rowing machine", 6, "repair", -3),
    ("Cable machine", 4, "working", 60), ("Bench press station", 8, "working", None), ("Elliptical trainer", 5, "broken", -10),
]
BATCHES = [  # name, trainer, days, start, end, capacity, members
    ("Sunrise Strength", 0, [0, 2, 4], (6, 0), (7, 0), 30, 26), ("Morning Yoga", 2, [0, 1, 2, 3, 4], (7, 30), (8, 30), 25, 21),
    ("Lunch Express", 1, [1, 3], (12, 30), (13, 15), 20, 12), ("Boxing Basics", 3, [1, 3, 5], (16, 0), (17, 0), 18, 14),
    ("Evening Burn", 5, [0, 1, 2, 3, 4], (18, 0), (19, 0), 35, 35), ("Zumba Night", 4, [2, 4], (19, 15), (20, 15), 40, 31),
]
ROUTINES = [
    ("Full Body Start", "General fitness", "beginner", "Goblet squat, 3 x 12\nIncline push-up, 3 x 10\nSeated row, 3 x 12\nPlank, 3 x 30 seconds"),
    ("Push Day", "Muscle gain", "intermediate", "Bench press, 4 x 8\nShoulder press, 3 x 10\nIncline dumbbell press, 3 x 10\nTriceps pushdown, 3 x 12"),
    ("Pull Day", "Muscle gain", "intermediate", "Deadlift, 4 x 5\nPull-up, 4 x 8\nBarbell row, 3 x 10\nBiceps curl, 3 x 12"),
    ("Leg Power", "Strength", "advanced", "Back squat, 5 x 5\nRomanian deadlift, 4 x 8\nWalking lunge, 3 x 12\nCalf raise, 4 x 15"),
    ("Conditioning Circuit", "Weight loss", "beginner", "Rowing machine, 5 minutes\nKettlebell swing, 4 x 15\nStep-up, 3 x 12\nBattle rope, 4 x 30 seconds"),
]
DIETS = [
    ("Balanced 2,000", "Maintain weight", 2000, "Breakfast: oats, banana and yoghurt\nLunch: rice, lentils and vegetables\nSnack: fruit and nuts\nDinner: chicken or paneer with salad"),
    ("Lean Cut 1,700", "Weight loss", 1700, "Breakfast: eggs and wholegrain toast\nLunch: grilled chicken or tofu with vegetables\nSnack: yoghurt\nDinner: lentil soup and salad"),
    ("Muscle Gain 2,800", "Muscle gain", 2800, "Breakfast: oats, eggs and milk\nLunch: rice, chicken or beans and vegetables\nSnack: peanut butter sandwich\nDinner: fish or paneer, potatoes and greens"),
]


class Command(BaseCommand):
    help = "Create a demo gym filled with a year of made-up data."

    @transaction.atomic
    def handle(self, *args, **options):
        if Gym.objects.filter(demo_date__isnull=False).exists():
            raise CommandError("There is already a demo gym, so nothing was added.")
        self.rng = random.Random(7)
        self.gym = Gym.objects.create(
            name="ROWX Fitness", tagline="Nepal", timezone="Asia/Kathmandu",
            demo_date=DEMO_DAY, subscription_ends_on=DEMO_DAY + timedelta(days=21),
        )

        members = []
        for tier, (price, target, start, ends) in TIERS.items():
            plan = Plan.objects.create(gym=self.gym, tier=tier, monthly_price=price, target_members=target)
            members += self.build_members(plan, start, ends)
        self.set_earlier_join_dates([m for m in members if m.joined_on is None])
        self.rng.shuffle(members)
        for number, member in enumerate(members, start=1):
            member.name = f"{self.rng.choice(FIRST)} {self.rng.choice(LAST)}"
            member.email = f"member{number}@example.com"
            member.paid_until = self.paid_until(member)
        routines, diets = self.add_routines()
        for member in self.rng.sample(members, 1500):
            member.workout, member.diet = self.rng.choice(routines), self.rng.choice(diets)
        Member.objects.bulk_create(members, batch_size=2000)

        self.add_payments(members)
        self.add_employees()
        self.add_expenses()
        self.add_inventory()
        current = [m for m in members if m.left_on is None]
        self.add_check_ins(current)
        self.add_reviews(current)
        self.add_batches(current)
        self.add_personal_training(self.gym)
        self.stdout.write(self.style.SUCCESS(f"Added {len(members):,} demo members to the gym ROWX Fitness."))

    def day_in(self, year, month):
        return date(year, month, self.rng.randint(1, 28))

    def build_members(self, plan, start, ends):
        active = [Member(gym=self.gym, plan=plan, joined_on=None) for _ in range(start)]
        everyone = list(active)
        for month, end in enumerate(ends, start=1):
            net = end - len(active)
            self.rng.shuffle(active)
            for _ in range(CHURN + max(-net, 0)):
                active.pop().left_on = self.day_in(YEAR, month)
            joined = [Member(gym=self.gym, plan=plan, joined_on=self.day_in(YEAR, month)) for _ in range(CHURN + max(net, 0))]
            # New members go in after the leavers are picked, so nobody leaves before joining.
            active += joined
            everyone += joined
        return everyone

    def set_earlier_join_dates(self, earlier):
        self.rng.shuffle(earlier)
        for index, member in enumerate(earlier):
            year = YEAR - 1 if index < JOINED_LAST_YEAR else self.rng.choice([YEAR - 3, YEAR - 2])
            member.joined_on = self.day_in(year, self.rng.randint(1, 12))

    def add_payments(self, members):
        payments, number = [], 0
        for month in range(1, 13):
            end = month_end(YEAR, month)
            for m in members:
                if m.joined_on <= end and (m.left_on is None or m.left_on > end):
                    number += 1
                    paid_on = date(YEAR, month, 28)
                    payments.append(Payment(
                        gym=self.gym, member=m, invoice_number=number, amount=m.plan.monthly_price, paid_on=paid_on,
                        method=self.rng.choice(METHODS), period_start=paid_on, period_end=add_months(paid_on, 1),
                    ))
        Payment.objects.bulk_create(payments, batch_size=4000)
        self.gym.next_invoice = number + 1
        self.gym.save()

    def add_expenses(self):
        for month, total in enumerate(EXPENSES, start=1):
            # December's payroll is left for the user to run.
            payroll = self.add_payroll(month) if month < 12 else 0
            rent, upkeep = total * 45 // 100, total * 30 // 100
            for category, amount in (("rent", rent), ("upkeep", upkeep), ("other", total - payroll - rent - upkeep)):
                Expense.objects.create(gym=self.gym, category=category, amount=amount, spent_on=date(YEAR, month, 25))

    def add_check_ins(self, members):
        def moment(day, first, last):
            at = datetime.combine(day, time(first)) + timedelta(minutes=self.rng.randrange((last - first) * 60))
            return at.replace(tzinfo=ZoneInfo(self.gym.timezone))

        visitors = iter(self.rng.sample(members, sum(VISITS.values())))
        rows = [CheckIn(member=next(visitors), checked_in_at=moment(DEMO_DAY, *slot)) for slot, n in VISITS.items() for _ in range(n)]
        last_week = DEMO_DAY - timedelta(days=7)
        rows += [CheckIn(member=m, checked_in_at=moment(last_week, 5, 21)) for m in self.rng.sample(members, VISITS_LAST_WEEK)]
        CheckIn.objects.bulk_create(rows)

    def add_reviews(self, members):
        stars = [s for s, n in RATINGS.items() for _ in range(n)]
        Review.objects.bulk_create(
            Review(member=m, stars=s, created_on=date(YEAR, 12, self.rng.randint(1, 28)) if m.joined_on.year == YEAR else self.day_in(YEAR, self.rng.randint(1, 12)))
            for m, s in zip(self.rng.sample(members, len(stars)), stars)
        )

    def paid_until(self, member):
        if member.left_on:
            return member.left_on
        draw = self.rng.random()
        if draw < 0.007:
            return DEMO_DAY - timedelta(days=self.rng.randint(1, 10))
        if draw < 0.015:
            return DEMO_DAY + timedelta(days=self.rng.randint(0, 7))
        return DEMO_DAY + timedelta(days=self.rng.randint(8, 30))

    def add_routines(self):
        fields = ("name", "goal", "level", "exercises")
        routines = [WorkoutRoutine.objects.create(gym=self.gym, **dict(zip(fields, row))) for row in ROUTINES]
        fields = ("name", "goal", "daily_calories", "meals")
        return routines, [DietChart.objects.create(gym=self.gym, **dict(zip(fields, row))) for row in DIETS]

    def add_batches(self, members):
        for name, trainer, days, start, end, capacity, count in BATCHES:
            batch = Batch.objects.create(
                gym=self.gym, name=name, trainer=self.employees[trainer], days=days,
                starts_at=time(*start), ends_at=time(*end), capacity=capacity,
            )
            batch.members.set(self.rng.sample(members, count))

    def add_employees(self):
        self.employees = [
            Employee.objects.create(gym=self.gym, name=name, job=job, speciality=speciality, monthly_salary=salary, joined_on=date(2024, 1 + n, 1))
            for n, (name, job, speciality, salary) in enumerate(EMPLOYEES)
        ]
        for back in range(1, DEMO_DAY.day):
            for n, person in enumerate(self.employees):
                status = "absent" if (n, back) in {(3, 6), (9, 12)} else "half" if (n, back) == (7, 9) else "present"
                Attendance.objects.create(gym=self.gym, employee=person, day=DEMO_DAY - timedelta(days=back), status=status)
        Leave.objects.create(gym=self.gym, employee=self.employees[2], kind="paid", starts_on=date(2027, 1, 4), ends_on=date(2027, 1, 6), reason="Family event")
        Leave.objects.create(gym=self.gym, employee=self.employees[7], kind="sick", starts_on=DEMO_DAY, ends_on=DEMO_DAY, status="approved", reason="Fever")

    def add_personal_training(self, gym):
        """Also used by prepare_demo, for a demo made before this existed."""
        trainers = list(gym.employees.filter(job="trainer", left_on=None).order_by("id"))
        members = gym.members.filter(left_on=None).order_by("id")
        for n, (goal, level, at, sessions, price, ago, done) in enumerate(PERSONAL_TRAINING[:len(members)] if trainers else []):
            start = DEMO_DAY - timedelta(days=ago)
            package = PersonalTraining.objects.create(
                gym=gym, member=members[n], trainer=trainers[n % len(trainers)], goal=goal, level=level, preferred_time=at, sessions=sessions,
                amount=price, method="cash", receipt_number=gym.next_invoice, starts_on=start, ends_on=add_months(start, 1), paid_on=start,
            )
            gym.next_invoice += 1
            TrainingSession.objects.bulk_create(TrainingSession(package=package, day=start + timedelta(days=d)) for d in range(done))
        gym.save(update_fields=["next_invoice"])

    def add_payroll(self, month):
        total = sum(person.monthly_salary for person in self.employees)
        paid_on = date(YEAR, month, 25)
        run = PayrollRun.objects.create(gym=self.gym, month=paid_on.replace(day=1), paid_on=paid_on)
        for person in self.employees:
            Payslip.objects.create(gym=self.gym, run=run, employee=person, salary=person.monthly_salary, absence=0)
        run.expense = Expense.objects.create(gym=self.gym, category="payroll", amount=total, spent_on=paid_on, note=f"Payroll for {run}", automatic=True)
        run.save()
        return total

    def add_inventory(self):
        for name, price, stock, low in PRODUCTS:
            product = Product.objects.create(gym=self.gym, name=name, price=price, quantity=stock, low_stock_at=low)
            sold = self.rng.randint(1, 4)
            StockEntry.objects.create(gym=self.gym, product=product, kind="correction", quantity=stock + sold, day=date(YEAR, 12, 1), note="Opening stock")
            StockEntry.objects.create(gym=self.gym, product=product, kind="sale", quantity=-sold, amount=price * sold, method="cash", day=DEMO_DAY)
        for name, quantity, condition, days in EQUIPMENT:
            due = DEMO_DAY + timedelta(days=days) if days is not None else None
            Equipment.objects.create(gym=self.gym, name=name, quantity=quantity, condition=condition, service_due_on=due)
