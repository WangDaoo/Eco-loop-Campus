"""Finds active accounts that still use a password published in this repository.

Used by scripts/start_domain_server.ps1 before the server becomes public.

  python check_default_passwords.py            print one JSON line, no password
  python check_default_passwords.py --set ID   give account ID the password in the
                                               environment variable ECOLOOP_NEW_PASSWORD
"""

import base64
import hashlib
import hmac
import json
import os
import secrets
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import psycopg

# bootstrap_local_admin.ps1, seed_utehy_demo_data.py and import_students_12523w4.py.
DEFAULT_PASSWORDS = ("123456",)
ITERATIONS = 120000


def digest(password, salt, iterations):
    raw = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("ascii"), iterations)
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def hash_password(password):
    salt = secrets.token_hex(16)
    return f"pbkdf2_sha256${ITERATIONS}${salt}${digest(password, salt, ITERATIONS)}"


def uses_default_password(password_hash):
    try:
        algorithm, iterations, salt, expected = str(password_hash or "").split("$", 3)
        return algorithm == "pbkdf2_sha256" and any(
            hmac.compare_digest(digest(password, salt, int(iterations)), expected)
            for password in DEFAULT_PASSWORDS
        )
    except ValueError:
        return False


def database_url():
    # The same order as get_database_url in app.py, so the check reads the served database.
    configured = os.getenv("DATABASE_URL", "").strip()
    if configured:
        return configured
    path = Path(__file__).resolve().parents[2] / ".runtime" / "DATABASE_URL.txt"
    return path.read_text(encoding="utf-8").strip()


def find_default_accounts(connection):
    rows = connection.execute(
        "select id, email, role, password_hash from users where status = 'active' order by email"
    ).fetchall()
    with ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 1)) as pool:
        flags = list(pool.map(lambda row: uses_default_password(row[3]), rows))
    result = {"admins": [], "others": {}}
    for (user_id, email, role, _), flagged in zip(rows, flags):
        if flagged and role == "admin":
            result["admins"].append({"id": user_id, "email": email})
        elif flagged:
            result["others"][role] = result["others"].get(role, 0) + 1
    return result


def set_password(connection, user_id, password):
    if len(password) < 8 or password in DEFAULT_PASSWORDS:
        raise SystemExit("ECOLOOP_NEW_PASSWORD needs at least 8 characters.")
    # The trigger integrity_password_sessions signs out every open session of the account.
    updated = connection.execute(
        "update users set password_hash = %s, updated_at = now() where id = %s",
        (hash_password(password), user_id),
    ).rowcount
    if updated != 1:
        raise SystemExit("Account not found.")


def main(arguments):
    with psycopg.connect(database_url()) as connection:
        if len(arguments) == 2 and arguments[0] == "--set":
            set_password(connection, arguments[1], os.getenv("ECOLOOP_NEW_PASSWORD", ""))
        elif not arguments:
            print(json.dumps(find_default_accounts(connection)))
        else:
            raise SystemExit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
