#!/usr/bin/env bash
# Run by the hosting platform before each deploy. The screens are already built in dist/.
set -o errexit
pip install -r requirements.txt
python backend/manage.py collectstatic --noinput
python backend/manage.py migrate --noinput
python backend/manage.py prepare_demo
