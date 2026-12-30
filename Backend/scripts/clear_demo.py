"""Remove the sample records that came from the design (everything marked demo = true), and the design's made-up
history on the Agent and Website screens. Reference data (services, knowledge base, settings) and anything real stays.

    python -m scripts.clear_demo
"""
import sys
from datetime import datetime, timezone

import psycopg
from psycopg.types.json import Jsonb

from app.config import get_settings

TABLES = ["order_events", "order_items", "callbacks", "busy_callbacks", "email_log", "inbox_messages", "knowledge_gaps", "escalations", "calls", "orders",
          "chat_sessions", "site_visits", "knowledge_docs", "app_users"]


def clear_history(conn: psycopg.Connection) -> None:
    """003_demo.sql gives the agent the design's versions 5 to 7 (marked 'demo') and the website the design's recent
    changes (two fields each, where published changes have three). Versions activated since then stay."""
    row = conn.execute("SELECT value FROM app_settings WHERE key = 'agent'").fetchone()
    if row:
        a = row[0]
        hist = a.get("version_history") or []
        keep = [h for h in hist if not (len(h) >= 5 and h[4] == "demo")]
        removed = len(hist) - len(keep)
        if removed:
            if not keep:   # nothing was activated since: back to the starting settings, as 002_seed.sql has them
                a["version"] = 1
                keep = [[1, datetime.now(timezone.utc).isoformat(timespec="seconds"), "Set up", "Starting settings"]]
            a["version_history"] = keep
            conn.execute("UPDATE app_settings SET value = %s WHERE key = 'agent'", (Jsonb(a),))
            print(f"agent versions: removed {removed}")
    row = conn.execute("SELECT value FROM app_settings WHERE key = 'website'").fetchone()
    if row:
        w = row[0]
        hist = w.get("history") or []
        keep = [h for h in hist if len(h) >= 3]
        if len(keep) != len(hist):
            w["history"] = keep
            conn.execute("UPDATE app_settings SET value = %s WHERE key = 'website'", (Jsonb(w),))
            print(f"website changes: removed {len(hist) - len(keep)}")


def clear(conn: psycopg.Connection) -> None:
    conn.execute("""DELETE FROM order_events WHERE order_id IN (SELECT id FROM orders WHERE demo)""")
    conn.execute("""DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE demo)""")
    for t in TABLES[2:]:
        n = conn.execute(f"DELETE FROM {t} WHERE demo").rowcount
        print(f"{t}: removed {n}")
    clear_history(conn)


def main() -> int:
    with psycopg.connect(get_settings().database_url) as conn:
        with conn.transaction():
            clear(conn)
    print("Sample data removed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
