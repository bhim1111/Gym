from datetime import date

from gym.models import Attendance, Employee, Expense, Leave, PayrollRun, Product
from gym.tests.test_api import ApiCase

# May 2026 has 31 days and the test gym's today is 31 May, so Rs 31,000 a month is Rs 1,000 a day.


class PayrollTests(ApiCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.asha = Employee.objects.create(gym=cls.gym, name="Asha", monthly_salary=31000, joined_on=date(2025, 1, 1))

    def mark(self, day, status):
        return self.post("attendance/", {"day": f"2026-05-{day:02}", "employees": [self.asha.pk], "status": status})

    def leave(self, kind, first, last, status="approved"):
        return Leave.objects.create(gym=self.gym, employee=self.asha, kind=kind, starts_on=date(2026, 5, first), ends_on=date(2026, 5, last), status=status)

    def prepare(self, month="2026-05-15"):
        return self.post("payroll/", {"month": month})

    def slip(self, run):
        return self.client.get(f"/api/payslips/?run={run['id']}").json()["results"][0]

    def test_full_month(self):
        run = self.prepare().json()
        self.assertEqual((run["month"], run["people"], run["total"]), ("2026-05-01", 1, "31000.00"))

    def test_absence_half_day_and_leave(self):
        self.mark(1, "absent")
        self.mark(2, "half")
        self.leave("unpaid", 4, 5)
        self.leave("paid", 6, 7)
        self.leave("unpaid", 10, 12, status="pending")
        self.mark(6, "absent")  # away on paid leave, so nothing is taken off
        self.mark(5, "present")  # came in after all
        slip = self.slip(self.prepare().json())
        self.assertEqual((slip["unpaid_days"], slip["absence"], slip["net"]), ("2.5", "2500.00", "28500.00"))

    def test_joining_and_leaving_part_way(self):
        Employee.objects.filter(pk=self.asha.pk).update(joined_on=date(2026, 5, 11), left_on=date(2026, 5, 20))
        self.assertEqual(self.prepare().json()["total"], "10000.00")
        self.assertEqual(self.prepare("2026-04-01").status_code, 400)

    def test_bonus_and_deduction_survive_recalculation(self):
        run = self.prepare().json()
        slip = self.slip(run)
        self.assertEqual(self.send("patch", f"payslips/{slip['id']}/", {"deduction": 40000}).status_code, 400)
        self.assertEqual(self.send("patch", f"payslips/{slip['id']}/", {"bonus": 5000, "deduction": 1500}).json()["net"], "34500.00")
        self.mark(1, "absent")
        self.assertEqual(self.post(f"payroll/{run['id']}/recalculate/").json()["total"], "33500.00")

    def test_paying_locks_and_records_one_expense(self):
        run = self.prepare().json()
        slip = self.slip(run)
        self.assertEqual(self.post(f"payroll/{run['id']}/pay/").json()["paid_on"], "2026-05-31")
        expense = Expense.objects.get()
        self.assertEqual((expense.amount, expense.category), (31000, "payroll"))
        self.assertEqual(self.post(f"payroll/{run['id']}/pay/").status_code, 400)
        self.assertEqual(self.send("patch", f"payslips/{slip['id']}/", {"bonus": 1}).status_code, 400)
        self.assertEqual(self.client.delete(f"/api/payroll/{run['id']}/").status_code, 400)
        self.assertEqual(self.client.delete(f"/api/expenses/{expense.pk}/").status_code, 400)
        self.assertEqual(self.client.delete(f"/api/employees/{self.asha.pk}/").status_code, 409)
        self.sign_in("manager")
        self.assertEqual(self.post(f"payroll/{run['id']}/reopen/").status_code, 403)
        self.sign_in("owner")
        self.assertIsNone(self.post(f"payroll/{run['id']}/reopen/").json()["paid_on"])
        self.assertEqual(Expense.objects.count(), 0)

    def test_one_payroll_per_month_and_never_ahead(self):
        self.prepare()
        self.assertEqual(self.prepare("2026-05-02").status_code, 400)
        self.assertEqual(self.prepare("2026-06-01").status_code, 400)
        self.assertEqual(PayrollRun.objects.count(), 1)


class AttendanceTests(ApiCase):
    def test_marking_twice_keeps_one_record(self):
        people = [Employee.objects.create(gym=self.gym, name=n).pk for n in "AB"]
        self.post("attendance/", {"employees": people, "status": "present"})
        sheet = self.post("attendance/", {"employees": people[:1], "status": "absent"}).json()
        self.assertEqual([row["status"] for row in sheet], ["absent", "present"])
        self.assertEqual(Attendance.objects.count(), 2)

    def test_not_in_advance(self):
        self.assertEqual(self.client.get("/api/attendance/?day=2026-06-01").status_code, 400)

    def test_leave_rules(self):
        who = Employee.objects.create(gym=self.gym, name="A").pk
        ask = lambda first, last: self.post("leave/", {"employee": who, "kind": "paid", "starts_on": first, "ends_on": last})
        self.assertEqual(ask("2026-06-05", "2026-06-01").status_code, 400)
        made = ask("2026-06-01", "2026-06-05").json()
        self.assertEqual(made["status"], "pending")
        self.assertEqual(ask("2026-06-04", "2026-06-08").status_code, 400)
        self.assertEqual(self.post(f"leave/{made['id']}/approve/").json()["status"], "approved")
        self.assertEqual(self.send("patch", f"leave/{made['id']}/", {"reason": "x"}).status_code, 400)

    def test_batches_only_need_names(self):
        Employee.objects.create(gym=self.gym, name="Coach", monthly_salary=50000)
        self.sign_in("trainer")
        self.assertEqual(set(self.client.get("/api/trainers/").json()["results"][0]), {"id", "name", "speciality"})


class StockTests(ApiCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.product = Product.objects.create(gym=cls.gym, name="Shake", price=350, quantity=10, low_stock_at=5)

    def entry(self, kind, quantity, **more):
        return self.post("stock/", {"product": self.product.pk, "kind": kind, "quantity": quantity, **more})

    def left(self):
        self.product.refresh_from_db()
        return self.product.quantity

    def test_sale(self):
        self.sign_in("reception")
        self.assertEqual(self.entry("sale", 11).status_code, 400)
        self.assertEqual(self.entry("sale", 0).status_code, 400)
        self.assertEqual(self.entry("sale", 3).json()["amount"], "1050.00")
        self.assertEqual(self.left(), 7)
        self.sign_in("owner")
        self.assertEqual(float(self.client.get("/api/report/").json()["income"]), 1050)
        self.assertEqual(self.client.get("/api/dashboard/").json()["finance"][4]["income"], 1050)

    def test_purchase_adds_an_expense_and_void_removes_it(self):
        self.assertEqual(self.entry("purchase", 5).status_code, 400)
        bought = self.entry("purchase", 5, amount=1000).json()
        self.assertEqual((self.left(), Expense.objects.get().amount), (15, 1000))
        self.assertEqual(self.post(f"stock/{bought['id']}/void/").status_code, 200)
        self.assertEqual((self.left(), Expense.objects.count()), (10, 0))
        self.assertEqual(self.post(f"stock/{bought['id']}/void/").status_code, 400)

    def test_sold_stock_cannot_be_voided_away(self):
        bought = self.entry("purchase", 5, amount=1000).json()
        self.entry("sale", 12)
        self.assertEqual(self.post(f"stock/{bought['id']}/void/").status_code, 400)
        self.assertEqual(self.left(), 3)

    def test_correction_sets_the_counted_number(self):
        self.assertEqual(self.entry("correction", 4).json()["quantity"], -6)
        self.assertEqual(self.left(), 4)
        self.assertIn("1 product is low", " ".join(a["title"] for a in self.client.get("/api/alerts/").json()))

    def test_reception_only_sells(self):
        self.entry("purchase", 5, amount=1000)
        self.sign_in("reception")
        self.assertEqual(self.entry("purchase", 5, amount=1).status_code, 403)
        self.assertEqual(self.entry("correction", 1).status_code, 403)
        self.assertEqual(self.client.get("/api/stock/").json()["count"], 0)

    def test_new_product_with_opening_stock(self):
        made = self.post("products/", {"name": "Bar", "price": 180, "opening_stock": 12}).json()
        self.assertEqual(made["quantity"], 12)
        self.assertEqual(self.client.get("/api/stock/").json()["results"][0]["note"], "Opening stock")
        self.assertEqual(Expense.objects.count(), 0)
        self.assertEqual(self.send("patch", f"products/{made['id']}/", {"opening_stock": 99}).json()["quantity"], 12)

    def test_quantity_cannot_be_typed_over(self):
        self.send("patch", f"products/{self.product.pk}/", {"quantity": 999})
        self.assertEqual(self.left(), 10)
