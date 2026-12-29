from datetime import date
from io import StringIO

from django.core.management import CommandError, call_command
from django.db.models import Sum
from django.test import TestCase

from gym.models import Batch, Gym, PersonalTraining, Product, StockEntry
from gym.tests.helpers import make_gym, make_staff


class DemoDashboardTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command("seed_demo", stdout=StringIO())
        cls.gym = Gym.objects.get()
        cls.owner = make_staff(cls.gym, "owner")

    def setUp(self):
        self.client.force_login(self.owner)

    def sold(self):
        # Sales and personal training of the demo's December.
        sales = StockEntry.objects.filter(kind="sale").aggregate(t=Sum("amount"))["t"]
        return float(sales + PersonalTraining.objects.aggregate(t=Sum("amount"))["t"])

    def dashboard(self):
        return self.client.get("/api/dashboard/").json()

    def test_figures(self):
        data = self.dashboard()
        self.assertEqual(data["membership"][0], {"month": "Jan", "gold": 1640, "silver": 2210, "platinum": 920})
        self.assertEqual(data["membership"][11], {"month": "Dec", "gold": 2050, "silver": 2640, "platinum": 1200})
        self.assertEqual(data["membersLastQuarter"], 5434)
        self.assertEqual(data["newMembers"], {"current": 2000, "previous": 1784})
        self.assertEqual(data["baseline"], {"label": "June", "members": {"gold": 1750, "silver": 2355, "platinum": 1005}})
        self.assertEqual(data["attendance"], {"early": 120, "morning": 85, "midday": 65, "afternoon": 70, "evening": 160})
        self.assertEqual(data["visitorsLastWeek"], 475)
        self.assertEqual(data["finance"][11], {"month": "Dec", "income": 23200000.0 + self.sold(), "expense": 16080000.0})
        self.assertEqual([r["count"] for r in data["ratings"]], [660, 324, 132, 48, 36])

    def test_future_months_stay_empty(self):
        Gym.objects.update(demo_date=date(2026, 3, 10))
        data = self.dashboard()
        self.assertEqual(data["membership"][3], {"month": "Apr"})
        self.assertEqual(data["baseline"]["label"], "December")

    def test_report_agrees_with_dashboard(self):
        report = self.client.get("/api/report/?from=2026-01-01&to=2026-12-31").json()
        finance = self.dashboard()["finance"]
        self.assertEqual(float(report["income"]), sum(m["income"] for m in finance))
        self.assertEqual(sum(float(p["total"]) for p in report["bySource"]), float(report["income"]))
        self.assertEqual(report["joined"] - report["left"], 5890 - 4690)

    def test_demo_batches_respect_capacity(self):
        self.assertTrue(all(b.members.count() <= b.capacity for b in Batch.objects.all()))

    def test_demo_stock_matches_its_entries(self):
        for product in Product.objects.annotate(moved=Sum("entries__quantity")):
            self.assertEqual(product.quantity, product.moved)

    def test_second_demo_gym_is_refused(self):
        with self.assertRaises(CommandError):
            call_command("seed_demo")


class EmptyDashboardTests(TestCase):
    def test_new_gym_starts_at_zero(self):
        gym = make_gym("New")
        self.client.force_login(make_staff(gym, "owner"))
        data = self.client.get("/api/dashboard/").json()
        self.assertEqual(data["membership"][0], {"month": "Jan", "gold": 0, "silver": 0, "platinum": 0})
        self.assertEqual(sum(data["attendance"].values()), 0)
