"""Create or update the database tables.

    python -m scripts.migrate           schema + reference data (services, knowledge base, default settings)
    python -m scripts.migrate --demo    also the sample orders, calls and emails from the design (marked demo)

Every file is safe to run more than once. Uses DATABASE_URL from .env or the environment.
"""
import argparse
import hashlib
import pathlib
import sys

import psycopg

from app.config import get_settings

HERE = pathlib.Path(__file__).resolve().parent.parent / "migrations"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--demo", action="store_true", help="also load the sample records from the design")
    args = ap.parse_args()
    files = ["001_schema.sql", "002_seed.sql"] + (["003_demo.sql"] if args.demo else [])
    url = get_settings().database_url
    with psycopg.connect(url, autocommit=False) as conn:
        for name in files:
            sql = (HERE / name).read_text()
            digest = hashlib.sha256(sql.encode()).hexdigest()[:16]
            with conn.transaction():
                conn.execute(sql)
                conn.execute("""INSERT INTO schema_migrations (name, checksum) VALUES (%s, %s)
                                ON CONFLICT (name) DO UPDATE SET checksum = EXCLUDED.checksum, applied_at = now()""", (name, digest))
            print(f"applied {name}")
    print("Database is ready.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
