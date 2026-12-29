from django.db import migrations

# Moves records made before there were separate gyms into one gym, and gives old
# payments an invoice number and a paid period.
FILL = """
INSERT INTO gym_gym (name, tagline, email, phone, address, currency, timezone, is_active, subscription, next_invoice, created_at)
SELECT 'My Gym', '', '', '', '', 'USD', 'Asia/Kathmandu', TRUE, 'basic', 1, now()
WHERE EXISTS (SELECT 1 FROM gym_plan) OR EXISTS (SELECT 1 FROM gym_expense);

UPDATE gym_plan SET gym_id = (SELECT min(id) FROM gym_gym);
UPDATE gym_member SET gym_id = (SELECT min(id) FROM gym_gym);
UPDATE gym_expense SET gym_id = (SELECT min(id) FROM gym_gym);
UPDATE gym_payment p SET
    gym_id = (SELECT min(id) FROM gym_gym),
    invoice_number = n.number,
    period_start = p.paid_on,
    period_end = (p.paid_on + interval '1 month')::date
FROM (SELECT id, row_number() OVER (ORDER BY paid_on, id) AS number FROM gym_payment) n WHERE n.id = p.id;
UPDATE gym_gym SET next_invoice = (SELECT coalesce(max(invoice_number), 0) + 1 FROM gym_payment);
UPDATE gym_member m SET paid_until = (SELECT max(period_end) FROM gym_payment p WHERE p.member_id = m.id);
"""


class Migration(migrations.Migration):
    dependencies = [("gym", "0002_multi_gym")]
    operations = [migrations.RunSQL(FILL, migrations.RunSQL.noop)]
