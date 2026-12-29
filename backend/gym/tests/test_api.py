from datetime import date, timedelta
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import CommandError, call_command
from django.test import Client, TestCase

from gym.models import AuditLog, Batch, CheckIn, DietChart, Employee, Equipment, Expense, Gym, Leave, Payment, PayrollRun, Payslip, Product, WorkoutRoutine
from gym.tests.helpers import PASSWORD, TODAY, make_gym, make_member, make_staff


class ApiCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.gym, cls.other = make_gym("Ours"), make_gym("Theirs")
        cls.users = {role: make_staff(cls.gym, role) for role in ("owner", "manager", "reception", "trainer")}
        cls.member, cls.foreign = make_member(cls.gym), make_member(cls.other, "Foreign")

    def setUp(self):
        self.sign_in("owner")

    def sign_in(self, role):
        self.client.force_login(self.users[role])

    def send(self, method, path, data=None):
        return getattr(self.client, method)(f"/api/{path}", data or {}, content_type="application/json")

    def post(self, path, data=None):
        return self.send("post", path, data)


class SeparationTests(ApiCase):
    """One customer must never see or touch another customer's records."""

    def test_other_gyms_records_are_invisible(self):
        batch = Batch.objects.create(gym=self.other, name="B", days=[0], starts_at="06:00", ends_at="07:00", capacity=5)
        worker = Employee.objects.create(gym=self.other, name="T")
        run = PayrollRun.objects.create(gym=self.other, month=TODAY.replace(day=1))
        records = {
            "members": self.foreign,
            "batches": batch,
            "plans": self.other.plans.first(),
            "employees": worker,
            "leave": Leave.objects.create(gym=self.other, employee=worker, starts_on=TODAY, ends_on=TODAY),
            "payroll": run,
            "payslips": Payslip.objects.create(gym=self.other, run=run, employee=worker, salary=1, absence=0),
            "products": Product.objects.create(gym=self.other, name="P", price=1),
            "equipment": Equipment.objects.create(gym=self.other, name="E"),
            "workouts": WorkoutRoutine.objects.create(gym=self.other, name="W", exercises="x"),
            "diets": DietChart.objects.create(gym=self.other, name="D", daily_calories=2000, meals="x"),
            "expenses": Expense.objects.create(gym=self.other, category="rent", amount=5, spent_on=TODAY),
            "staff": make_staff(self.other, "owner").staff,
        }
        for path, record in records.items():
            with self.subTest(path):
                listed = self.client.get(f"/api/{path}/").json()["results"]
                self.assertNotIn(record.pk, [row["id"] for row in listed])
                self.assertEqual(self.send("patch", f"{path}/{record.pk}/", {"name": "Taken"}).status_code, 405 if path == "payroll" else 404)
                self.assertIn(self.client.delete(f"/api/{path}/{record.pk}/").status_code, (404, 405))

    def test_other_gyms_records_cannot_be_linked(self):
        plan = self.other.plans.first().pk
        self.assertEqual(self.post("members/", {"name": "X", "plan": plan}).status_code, 400)
        self.assertEqual(self.post("payments/", {"member": self.foreign.pk}).status_code, 400)
        batch = Batch.objects.create(gym=self.gym, name="B", days=[0], starts_at="06:00", ends_at="07:00", capacity=5)
        self.assertEqual(self.post(f"batches/{batch.pk}/enrol/", {"member": self.foreign.pk}).status_code, 400)
        self.assertEqual(self.post(f"members/{self.foreign.pk}/check-in/").status_code, 404)
        worker, product = Employee.objects.create(gym=self.other, name="T"), Product.objects.create(gym=self.other, name="P", price=1, quantity=5)
        self.assertEqual(self.post("attendance/", {"employees": [worker.pk], "status": "present"}).status_code, 400)
        self.assertEqual(self.post("leave/", {"employee": worker.pk, "starts_on": "2026-05-01", "ends_on": "2026-05-01"}).status_code, 400)
        self.assertEqual(self.post("stock/", {"product": product.pk, "kind": "sale", "quantity": 1}).status_code, 400)

    def test_gym_cannot_be_chosen_by_the_client(self):
        self.post("employees/", {"name": "Mine", "gym": self.other.pk})
        self.assertEqual(Employee.objects.get(name="Mine").gym, self.gym)

    def test_export_and_dashboard_cover_one_gym(self):
        body = b"".join(self.client.get("/api/export/members/").streaming_content).decode()
        self.assertIn("Asha", body)
        self.assertNotIn("Foreign", body)
        self.assertEqual(self.client.get("/api/dashboard/").json()["membership"][4]["gold"], 1)


class RoleTests(ApiCase):
    def test_signed_out_requests_are_refused(self):
        self.client.logout()
        for path in ("dashboard", "members", "payments", "report", "staff", "export/members", "gym", "audit", "alerts"):
            with self.subTest(path):
                self.assertEqual(self.client.get(f"/api/{path}/").status_code, 401)

    def test_who_can_read(self):
        allowed = {
            "members/": "owner manager reception trainer", "payments/": "owner manager reception",
            "expenses/": "owner manager", "report/": "owner manager", "export/payments/": "owner manager",
            "audit/": "owner manager", "staff/": "owner", "employees/": "owner manager", "attendance/": "owner manager",
            "leave/": "owner manager", "payroll/": "owner manager", "payslips/": "owner manager", "export/payroll/": "owner manager",
            "products/": "owner manager reception", "stock/": "owner manager reception", "trainers/": "owner manager reception trainer", "pt/": "owner manager reception trainer",
        }
        for path, roles in allowed.items():
            for role in self.users:
                with self.subTest(path=path, role=role):
                    self.sign_in(role)
                    self.assertEqual(self.client.get(f"/api/{path}").status_code, 200 if role in roles.split() else 403)

    def test_who_can_write(self):
        allowed = {
            "members/": "owner manager reception", "payments/": "owner manager reception", "workouts/": "owner manager trainer",
            "employees/": "owner manager", "expenses/": "owner manager", "plans/": "owner", "staff/": "owner",
            "attendance/": "owner manager", "leave/": "owner manager", "payroll/": "owner manager",
            "products/": "owner manager", "stock/": "owner manager reception", "equipment/": "owner manager",
        }
        for path, roles in allowed.items():
            for role in self.users:
                with self.subTest(path=path, role=role):
                    self.sign_in(role)
                    self.assertEqual(self.post(path).status_code, 400 if role in roles.split() else 403)

    def test_only_management_sees_money_on_the_dashboard(self):
        for role, visible in (("manager", True), ("reception", False), ("trainer", False)):
            self.sign_in(role)
            self.assertEqual(self.client.get("/api/dashboard/").json()["finance"] is not None, visible)

    def test_only_management_voids_payments(self):
        self.sign_in("reception")
        payment = self.post("payments/", {"member": self.member.pk}).json()
        self.assertEqual(self.post(f"payments/{payment['id']}/void/").status_code, 403)

    def test_owner_cannot_demote_or_lock_out_themselves(self):
        me = self.users["owner"].staff.pk
        self.assertEqual(self.send("patch", f"staff/{me}/", {"role": "trainer"}).status_code, 400)
        self.assertEqual(self.send("patch", f"staff/{me}/", {"is_active": False}).status_code, 400)

    def test_ended_subscription_is_read_only(self):
        Gym.objects.filter(pk=self.gym.pk).update(subscription_ends_on=TODAY - timedelta(days=1))
        self.assertEqual(self.client.get("/api/members/").status_code, 200)
        self.assertEqual(self.post("employees/", {"name": "T"}).status_code, 403)


class MoneyTests(ApiCase):
    def pay(self, **data):
        return self.post("payments/", {"member": self.member.pk, **data})

    def test_payment_extends_membership(self):
        first = self.pay().json()
        self.assertEqual((first["invoice_number"], first["amount"]), (1, "50.00"))
        self.assertEqual((first["period_start"], first["period_end"]), ("2026-05-31", "2026-06-30"))
        second = self.pay(months=3, amount="120.50").json()
        self.assertEqual((second["invoice_number"], second["period_start"], second["period_end"]), (2, "2026-06-30", "2026-09-30"))
        self.member.refresh_from_db()
        self.assertEqual(self.member.paid_until, date(2026, 9, 30))

    def test_invoice_numbers_are_separate_per_gym(self):
        self.pay()
        self.client.force_login(make_staff(self.other, "owner"))
        self.assertEqual(self.post("payments/", {"member": self.foreign.pk}).json()["invoice_number"], 1)

    def test_void_restores_dates_and_totals(self):
        first, second = self.pay().json(), self.pay().json()
        self.assertEqual(self.post(f"payments/{first['id']}/void/").status_code, 400)
        self.assertEqual(self.post(f"payments/{second['id']}/void/").status_code, 200)
        self.assertEqual(self.post(f"payments/{second['id']}/void/").status_code, 400)
        self.member.refresh_from_db()
        self.assertEqual(self.member.paid_until, date(2026, 6, 30))
        self.assertEqual(float(self.client.get("/api/report/").json()["income"]), 50)

    def test_payments_cannot_be_rewritten(self):
        payment = self.pay().json()["id"]
        self.assertEqual(self.send("patch", f"payments/{payment}/", {"amount": 1}).status_code, 405)
        self.assertEqual(self.client.delete(f"/api/payments/{payment}/").status_code, 405)

    def test_bad_amounts_are_refused(self):
        for data in ({"amount": -5}, {"months": 0}, {"months": 25}, {"method": "gold"}):
            with self.subTest(data):
                self.assertEqual(self.pay(**data).status_code, 400)
        self.assertEqual(Payment.objects.count(), 0)


class DailyWorkTests(ApiCase):
    def test_member_life_cycle(self):
        plan = self.gym.plans.first().pk
        made = self.post("members/", {"name": "Bina", "email": "Bina@Example.com", "plan": plan}).json()
        self.assertEqual((made["email"], made["joined_on"], made["status"]), ("bina@example.com", "2026-05-31", "overdue"))
        self.assertEqual(self.post("members/", {"name": "Copy", "email": "bina@example.com", "plan": plan}).status_code, 400)
        self.assertEqual(self.post("members/", {"name": "Late", "plan": plan, "joined_on": "2026-06-05"}).status_code, 400)
        self.assertEqual(self.post(f"members/{made['id']}/end/").json()["status"], "left")
        self.assertEqual(self.post(f"members/{made['id']}/check-in/").status_code, 400)
        self.assertEqual(self.post("payments/", {"member": made["id"]}).status_code, 400)
        self.assertIsNone(self.post(f"members/{made['id']}/reactivate/").json()["left_on"])
        self.assertEqual(self.client.delete(f"/api/members/{made['id']}/").status_code, 405)

    def test_members_without_email_are_allowed(self):
        plan = self.gym.plans.first().pk
        for name in ("One", "Two"):
            self.assertEqual(self.post("members/", {"name": name, "plan": plan}).status_code, 201)

    def test_one_check_in_per_day(self):
        self.assertEqual(self.post(f"members/{self.member.pk}/check-in/").status_code, 200)
        self.assertEqual(self.post(f"members/{self.member.pk}/check-in/").status_code, 400)
        self.assertEqual(CheckIn.objects.count(), 1)
        self.assertEqual(sum(self.client.get("/api/dashboard/").json()["attendance"].values()), 1)

    def test_status_filters(self):
        for name, days in (("Late", -1), ("Soon", 3), ("Fine", 20)):
            make_member(self.gym, name, paid_until=TODAY + timedelta(days=days))
        for status, names in {"overdue": {"Asha", "Late"}, "due": {"Soon"}, "active": {"Fine"}, "left": set()}.items():
            rows = self.client.get(f"/api/members/?status={status}").json()["results"]
            self.assertEqual({r["name"] for r in rows}, names)
            self.assertTrue(all(r["status"] == status for r in rows))

    def test_batches(self):
        data = {"name": "Yoga", "days": [0, 2], "starts_at": "06:00", "ends_at": "07:00", "capacity": 1}
        self.assertEqual(self.post("batches/", {**data, "ends_at": "05:00"}).status_code, 400)
        for days in ([], [7], [1, 1], "x"):
            self.assertEqual(self.post("batches/", {**data, "days": days}).status_code, 400)
        batch = self.post("batches/", data).json()["id"]
        self.assertEqual(self.post(f"batches/{batch}/enrol/", {"member": self.member.pk}).status_code, 204)
        self.assertEqual(self.post(f"batches/{batch}/enrol/", {"member": make_member(self.gym, "B").pk}).status_code, 400)
        self.assertEqual(self.client.get("/api/batches/").json()["results"][0]["member_count"], 1)
        self.assertEqual(self.client.get("/api/alerts/").json()[-1]["title"], "Yoga is full")
        self.post(f"batches/{batch}/remove/", {"member": self.member.pk})
        self.assertEqual(Batch.objects.get().members.count(), 0)

    def test_plan_in_use_cannot_be_deleted(self):
        self.assertEqual(self.client.delete(f"/api/plans/{self.gym.plans.first().pk}/").status_code, 409)

    def test_changes_are_logged(self):
        self.post("employees/", {"name": "Kiran"})
        entry = AuditLog.objects.get()
        self.assertEqual((entry.gym, entry.user, entry.action, entry.target), (self.gym, self.users["owner"], "Added employee", "Kiran"))
        self.send("patch", f"members/{self.member.pk}/", {"phone": "9800000000"})
        self.assertEqual(AuditLog.objects.first().action, "Changed member")

    def test_export_disarms_formulas(self):
        make_member(self.gym, "=HYPERLINK(1)")
        body = b"".join(self.client.get("/api/export/members/").streaming_content).decode()
        self.assertIn("\n'=HYPERLINK(1)", body)


class SignInTests(TestCase):
    def setUp(self):
        cache.clear()
        self.gym = make_gym("Ours")
        self.user = make_staff(self.gym, "owner")
        self.user.set_password(PASSWORD)
        self.user.save()

    def login(self, password=PASSWORD, client=None, **headers):
        return (client or self.client).post(
            "/api/login/", {"username": self.user.email.upper(), "password": password}, content_type="application/json", **headers)

    def test_sign_in_and_out(self):
        self.assertIsNone(self.client.get("/api/session/").json()["user"])
        self.assertEqual(self.login("wrong").status_code, 400)
        self.assertEqual(self.login().json()["gym"]["name"], "Ours")
        self.assertEqual(self.client.get("/api/session/").json()["user"]["role"], "owner")
        self.client.post("/api/logout/")
        self.assertIsNone(self.client.get("/api/session/").json()["user"])

    def test_repeated_guesses_are_slowed_down(self):
        codes = [self.login("wrong").status_code for _ in range(11)]
        self.assertEqual((codes[0], codes[-1]), (400, 429))

    def test_csrf_token_is_required(self):
        strict = Client(enforce_csrf_checks=True)
        self.assertEqual(self.login(client=strict).status_code, 403)
        token = strict.get("/api/session/").cookies["csrftoken"].value
        self.assertEqual(self.login(client=strict, HTTP_X_CSRFTOKEN=token).status_code, 200)
        self.assertEqual(strict.post("/api/employees/", {"name": "T"}, content_type="application/json").status_code, 403)

    def test_blocked_gym_and_unlinked_account_cannot_sign_in(self):
        Gym.objects.update(is_active=False)
        self.assertEqual(self.login().status_code, 400)
        self.client.force_login(get_user_model().objects.create(username="nobody"))
        self.assertEqual(self.client.get("/api/members/").status_code, 403)

    def test_owner_adds_staff_who_can_sign_in(self):
        self.login()
        data = {"name": "Rita", "email": "Rita@Example.com", "role": "reception", "password": "12345"}
        self.assertIn("password", self.client.post("/api/staff/", data, content_type="application/json").json())
        made = self.client.post("/api/staff/", {**data, "password": PASSWORD}, content_type="application/json")
        self.assertEqual(made.status_code, 201)
        self.assertNotIn("password", made.json())
        self.assertTrue(Client().login(username="rita@example.com", password=PASSWORD))
        self.client.patch(f"/api/staff/{made.json()['id']}/", {"is_active": False}, content_type="application/json")
        self.assertFalse(Client().login(username="rita@example.com", password=PASSWORD))

    def test_changing_your_password(self):
        self.login()

        def change(current, new):
            data = {"current_password": current, "new_password": new}
            return self.client.post("/api/password/", data, content_type="application/json").status_code

        self.assertEqual(change("wrong", "another-good-one"), 400)
        self.assertEqual(change(PASSWORD, "123"), 400)
        self.assertEqual(change(PASSWORD, "another-good-one"), 204)
        self.assertIsNotNone(self.client.get("/api/session/").json()["user"])

    def test_create_gym_command(self):
        args = ["create_gym", "Third", "--owner", "Hari", "--email", "hari@example.com"]
        with patch("gym.management.commands.create_gym.getpass", return_value="123"), self.assertRaises(CommandError):
            call_command(*args)
        with patch("gym.management.commands.create_gym.getpass", return_value=PASSWORD):
            call_command(*args, stdout=StringIO())
        gym = Gym.objects.get(name="Third")
        self.assertEqual((gym.plans.count(), gym.timezone, gym.staffs.get().role), (3, "Asia/Kathmandu", "owner"))
