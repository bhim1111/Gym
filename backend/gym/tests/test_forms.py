from datetime import date

from gym.models import Employee, Member, Payment, PersonalTraining, TrainingSession
from gym.tests.helpers import make_member
from gym.tests.test_api import ApiCase

# The test gym's today is 31 May 2026.


class MembershipFormTests(ApiCase):
    def form(self, **more):
        return {"name": "Zoya", "plan": self.gym.plans.first().pk, **more}

    def test_details_and_first_payment_together(self):
        made = self.post("members/", self.form(
            gender="female", date_of_birth="1998-04-02", address="Baneshwor", emergency_name="Ram", emergency_phone="98",
            health_notes="Knee injury", first_payment={"months": 3, "amount": "9000", "method": "wallet"})).json()
        self.assertEqual((made["health_notes"], made["paid_until"], made["status"]), ("Knee injury", "2026-08-31", "active"))
        payment = Payment.objects.get()
        self.assertEqual((payment.amount, payment.months, payment.method, payment.recorded_by), (9000, 3, "wallet", self.users["owner"]))

    def test_paying_later(self):
        for extra in ({}, {"first_payment": None}):
            self.assertEqual(self.post("members/", self.form(**extra)).json()["status"], "overdue")
        self.assertEqual(Payment.objects.count(), 0)

    def test_bad_payment_adds_no_member(self):
        before = Member.objects.count()
        self.assertEqual(self.post("members/", self.form(first_payment={"months": 0, "method": "cash"})).status_code, 400)
        self.assertEqual(Member.objects.count(), before)

    def test_birth_year_is_checked(self):
        for day in ("2026-05-01", "1850-01-01"):
            self.assertIn("date_of_birth", self.post("members/", self.form(date_of_birth=day)).json())

    def test_editing_takes_no_payment(self):
        self.send("patch", f"members/{self.member.pk}/", {"first_payment": {"months": 1, "method": "cash"}, "address": "Patan"})
        self.member.refresh_from_db()
        self.assertEqual((self.member.address, Payment.objects.count()), ("Patan", 0))


class PersonalTrainingTests(ApiCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.coach = Employee.objects.create(gym=cls.gym, name="Asha", job="trainer")

    def add(self, **more):
        return self.post("pt/", {"member": self.member.pk, "trainer": self.coach.pk, "sessions": 2, "starts_on": "2026-05-31",
                                 "ends_on": "2026-06-30", "amount": 12000, "method": "cash", **more})

    def test_counts_as_income_and_shares_receipt_numbers(self):
        self.assertEqual(self.add().json()["receipt_number"], 1)
        self.assertEqual(self.post("payments/", {"member": self.member.pk, "months": 1, "amount": 1000}).json()["invoice_number"], 2)
        report = self.client.get("/api/report/").json()
        self.assertEqual(float(report["income"]), 13000)
        self.assertIn({"label": "Personal training", "total": 12000}, [{**r, "total": float(r["total"])} for r in report["bySource"]])
        self.assertEqual(self.client.get("/api/dashboard/").json()["finance"][4]["income"], 13000)
        self.assertEqual(self.client.get("/api/export/pt/").status_code, 200)

    def test_sessions(self):
        pk = self.add().json()["id"]
        self.sign_in("trainer")
        self.assertEqual(self.post(f"pt/{pk}/session/").json()["session_days"], ["2026-05-31"])
        self.assertEqual(self.post(f"pt/{pk}/session/").status_code, 400)
        self.assertEqual(self.post(f"pt/{pk}/undo-session/").status_code, 403)
        TrainingSession.objects.create(package_id=pk, day=date(2026, 5, 30))
        self.assertEqual(self.client.get(f"/api/pt/{pk}/").json()["status"], "finished")
        self.assertEqual([self.client.get(f"/api/pt/?status={s}").json()["count"] for s in ("active", "finished")], [0, 1])
        self.sign_in("owner")
        self.assertEqual(self.post(f"pt/{pk}/undo-session/").json()["status"], "active")

    def test_not_before_it_starts(self):
        pk = self.add(starts_on="2026-06-05").json()["id"]
        self.assertEqual(self.post(f"pt/{pk}/session/").status_code, 400)

    def test_agreed_terms_do_not_change(self):
        pk = self.add().json()["id"]
        changed = self.send("patch", f"pt/{pk}/", {"amount": 1, "sessions": 99, "goal": "Strength", "ends_on": "2026-07-15"}).json()
        self.assertEqual((changed["amount"], changed["sessions"], changed["goal"], changed["ends_on"]), ("12000.00", 2, "Strength", "2026-07-15"))
        self.assertEqual(self.send("patch", f"pt/{pk}/", {"ends_on": "2026-05-01"}).status_code, 400)

    def test_cancel(self):
        used, unused = self.add().json()["id"], self.add().json()["id"]
        self.post(f"pt/{used}/session/")
        self.assertEqual(self.post(f"pt/{used}/cancel/").status_code, 400)
        self.sign_in("reception")
        self.assertEqual(self.post(f"pt/{unused}/cancel/").status_code, 403)
        self.sign_in("owner")
        self.assertEqual(self.post(f"pt/{unused}/cancel/").json()["status"], "cancelled")
        self.assertEqual(float(self.client.get("/api/report/").json()["income"]), 12000)
        self.assertEqual(self.post(f"pt/{unused}/session/").status_code, 400)

    def test_rules(self):
        self.assertIn("ends_on", self.add(ends_on="2026-05-01").json())
        self.assertIn("member", self.add(member=self.foreign.pk).json())
        self.assertIn("member", self.add(member=make_member(self.gym, "Gone", left_on=date(2026, 5, 1)).pk).json())
        stranger = Employee.objects.create(gym=self.other, name="T")
        self.assertIn("trainer", self.add(trainer=stranger.pk).json())
        pk = PersonalTraining.objects.create(gym=self.other, member=self.foreign, trainer=stranger, receipt_number=1, sessions=1, starts_on=date(2026, 5, 1),
                                             ends_on=date(2026, 6, 1), paid_on=date(2026, 5, 1), amount=1).pk
        self.assertEqual(self.post(f"pt/{pk}/session/").status_code, 404)

    def test_trainers_see_health_but_not_money(self):
        Member.objects.filter(pk=self.member.pk).update(health_notes="Asthma")
        pk = self.add().json()["id"]
        self.sign_in("trainer")
        seen = self.client.get(f"/api/pt/{pk}/").json()
        self.assertEqual(seen["member_health"], "Asthma")
        self.assertNotIn("amount", seen)
