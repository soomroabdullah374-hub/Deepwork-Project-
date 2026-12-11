"""Remove the sample records that came from the design (everything marked demo = true).
Reference data (services, knowledge base, settings) and anything real stays.

    python -m scripts.clear_demo
"""
import sys

import psycopg

from app.config import get_settings

TABLES = ["order_events", "order_items", "callbacks", "email_log", "inbox_messages", "knowledge_gaps", "escalations", "calls", "orders",
          "chat_sessions", "site_visits"]


def main() -> int:
    with psycopg.connect(get_settings().database_url) as conn:
        with conn.transaction():
            conn.execute("""DELETE FROM order_events WHERE order_id IN (SELECT id FROM orders WHERE demo)""")
            conn.execute("""DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE demo)""")
            for t in TABLES[2:]:
                n = conn.execute(f"DELETE FROM {t} WHERE demo").rowcount
                print(f"{t}: removed {n}")
    print("Sample data removed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
