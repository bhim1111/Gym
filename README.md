# ROWX Fitness gym management

One installation serves many gyms, each with its own members, staff and money. All amounts are in Nepalese rupees.
Django 5.2, Django REST Framework, PostgreSQL, React 19, Tailwind CSS 4, Recharts 3.

## Run it on your computer

    source .venv/bin/activate
    python backend/manage.py runserver

Open http://127.0.0.1:8000 and sign in. To make the first account:
`python backend/manage.py createsuperuser`. That is the vendor account: it sees the
oldest gym in the app, and every gym at `/admin/`.

First-time setup on a new machine (PostgreSQL 14 or newer):

    python3 -m venv .venv && source .venv/bin/activate
    pip install -r requirements.txt
    cp .env.example .env                  # then fill in your database login
    createdb gym_dashboard
    python backend/manage.py migrate
    python backend/manage.py seed_demo    # optional demo gym

## Add a customer

    python backend/manage.py create_gym "Everest Gym" --owner "Hari Rai" --email hari@example.com

It asks for a first password. The owner then sets plan prices and adds logins in Settings.
In `/admin/`, open the gym to set the subscription end date (the gym becomes read-only
after it) or untick "is active" to block sign-in. A demo gym has a fixed "demo date".

## Who can do what

| | Owner | Manager | Reception | Trainer |
|---|---|---|---|---|
| Members, check-ins, batch places | change | change | change | view |
| Batches | change | change | view | view |
| Workouts, diets | change | change | view | change |
| Take payments, sell personal training | yes | yes | yes | no |
| Mark a training session as done | yes | yes | yes | yes |
| Sell products | yes | yes | yes | no |
| Products, stock, equipment | change | change | view | no |
| Employees, attendance, leave, payroll | change | change | no | no |
| Reopen a paid payroll | yes | no | no | no |
| Void payments and sales, expenses, reports, exports, activity | yes | yes | no | no |
| Plans, logins, gym settings | yes | no | no | no |

The rules live in `backend/gym/api/permissions.py` and on each view in `views.py`.

## Payroll and stock

- Payroll uses English calendar months. One day's pay is the salary divided by the days in
  the month. Absent days, half days and approved unpaid leave are taken off; unmarked days count as worked.
- Tax and SSF are not calculated. Type them in as a deduction on the payslip.
- Marking a payroll as paid, or adding bought stock, creates the expense, so do not enter it again.
- Stock changes only through sales, purchases and corrections. Mistakes are voided, never edited.

## Put it online

1. In `.env` set `DEBUG=0`, `SECRET_KEY`, `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS` and,
   behind a proxy, `BEHIND_PROXY=1`. The app must be reached over HTTPS.
2. `python backend/manage.py migrate` and `python backend/manage.py collectstatic --noinput`
3. `gunicorn --chdir backend config.wsgi --workers 3 --bind 127.0.0.1:8000`
4. Back up daily: `pg_dump -Fc gym_dashboard > gym.dump`
5. Point an uptime monitor at `/api/health/`.

### A free demo on Render

Make a free PostgreSQL database at https://neon.tech and copy its address. In Render choose
New > Blueprint and pick this repository, which holds `render.yaml`. Enter the address, an email
and a password: the last two become the sign-in for a gym with sample data. Do not keep real records there.

For a real gym leave `DEMO_EMAIL` and `DEMO_PASSWORD` unset and use `create_gym`.

## Change the code

- Tests: `python backend/manage.py test gym`
- Screens: needs Node 20.19 or newer. `npm install`, then `npm run dev` (with Django
  running), and `npm run build` to update `dist/index.html`, which Django serves. Commit that file too.
- Models: `backend/gym/models.py`. Dashboard figures: `stats.py`. Payment, payroll and stock rules: `services.py`.
- Colours and font: `src/index.css`. Product name on the sign-in page: `src/data/mockData.js`.
- Opened directly as a file, `dist/index.html` shows a sample dashboard only.
- Hero photo source: `src/assets/CREDITS.md`.
