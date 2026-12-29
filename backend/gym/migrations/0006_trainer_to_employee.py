from django.db import migrations, models
from django.utils import timezone


def keep_leavers(apps, schema_editor):
    apps.get_model("gym", "Employee").objects.filter(is_active=False).update(left_on=timezone.localdate())


class Migration(migrations.Migration):
    dependencies = [("gym", "0005_rupees_only")]
    operations = [
        migrations.RenameModel("Trainer", "Employee"),
        migrations.AddField("employee", "left_on", models.DateField(blank=True, null=True, help_text="Last working day. Leave empty while they work here.")),
        migrations.RunPython(keep_leavers, migrations.RunPython.noop),
        migrations.RemoveField("employee", "is_active"),
    ]
