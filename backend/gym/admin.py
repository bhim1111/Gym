"""The vendor's back office: customers, subscriptions and support access.

Gyms do their daily work in the app itself, which also checks roles and logs changes.
"""
from django.contrib import admin

from .models import (
    AuditLog, Batch, CheckIn, DietChart, Employee, Equipment, Expense, Gym, Member, Payment, PayrollRun, Payslip,
    PersonalTraining, Plan, Product,
    Review, Staff, StockEntry, WorkoutRoutine,
)

admin.site.site_header = admin.site.site_title = "ROWX Fitness administration"


class StaffInline(admin.TabularInline):
    model = Staff
    extra = 0
    autocomplete_fields = ["user"]


@admin.register(Gym)
class GymAdmin(admin.ModelAdmin):
    list_display = ["name", "subscription", "subscription_ends_on", "is_active", "created_at"]
    list_filter = ["subscription", "is_active"]
    search_fields = ["name", "email"]
    inlines = [StaffInline]


@admin.register(Member)
class MemberAdmin(admin.ModelAdmin):
    list_display = ["name", "gym", "email", "plan", "joined_on", "left_on", "paid_until"]
    list_filter = ["gym", ("left_on", admin.EmptyFieldListFilter)]
    list_select_related = ["gym", "plan"]
    search_fields = ["name", "email", "phone"]


class ReadOnlyAdmin(admin.ModelAdmin):
    """Receipts and the activity log can be looked at here, never rewritten."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Payment)
class PaymentAdmin(ReadOnlyAdmin):
    list_display = ["invoice_number", "gym", "member", "amount", "method", "paid_on", "voided_at"]
    list_filter = ["gym", "method"]
    list_select_related = ["gym", "member"]
    search_fields = ["member__name"]


@admin.register(Expense, PayrollRun, Payslip, PersonalTraining, StockEntry)
class MoneyRecordAdmin(ReadOnlyAdmin):
    list_display = ["__str__", "gym"]
    list_filter = ["gym"]
    list_select_related = ["gym"]


@admin.register(AuditLog)
class AuditLogAdmin(ReadOnlyAdmin):
    list_display = ["created_at", "gym", "user", "action", "target"]
    list_filter = ["gym"]
    list_select_related = ["gym", "user"]


@admin.register(CheckIn, Review)
class MemberRecordAdmin(admin.ModelAdmin):
    list_display = ["__str__"]
    list_select_related = ["member"]
    autocomplete_fields = ["member"]


@admin.register(Plan, Employee, WorkoutRoutine, DietChart, Product, Equipment)
class GymRecordAdmin(admin.ModelAdmin):
    list_display = ["__str__", "gym"]
    list_filter = ["gym"]
    list_select_related = ["gym"]


@admin.register(Batch)
class BatchAdmin(GymRecordAdmin):
    autocomplete_fields = ["members"]
