"""Add a dashboard user, or reset a user's password.

    python -m scripts.create_user owner@example.com "Amina Khan" --role Owner
    python -m scripts.create_user staff@example.com "Laiba Noor"            (asks for the password)
"""
import argparse
import getpass
import sys

import psycopg
from psycopg.rows import dict_row

from app.config import get_settings
from app.security import hash_password


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("email")
    ap.add_argument("name")
    ap.add_argument("--role", choices=["Owner", "Staff"], default="Staff")
    ap.add_argument("--password", help="leave out to type it in without it showing")
    a = ap.parse_args()
    pw = a.password or getpass.getpass("Password (at least 8 characters): ")
    if len(pw) < 8:
        print("The password must be at least 8 characters.")
        return 1
    with psycopg.connect(get_settings().database_url, row_factory=dict_row) as conn:
        row = conn.execute(
            """INSERT INTO users (email, name, role, password_hash) VALUES (%s, %s, %s, %s)
               ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role, password_hash = EXCLUDED.password_hash,
                                                 failed_logins = 0, locked_until = NULL
               RETURNING id, (xmax = 0) AS created""",
            (a.email.strip().lower(), a.name.strip(), a.role, hash_password(pw))).fetchone()
    print(("Created" if row["created"] else "Updated") + f" {a.email} ({a.role}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
