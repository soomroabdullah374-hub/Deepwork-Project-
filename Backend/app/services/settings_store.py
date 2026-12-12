"""Settings edited in the dashboard (agent, business, website), stored as JSON in app_settings."""
from psycopg import Connection

from .. import db

DEFAULT_BUSINESS = {
    # Monday .. Sunday: [open?, opens, closes]
    "days": [[1, "09:00", "18:00"]] * 5 + [[1, "10:00", "15:00"], [0, "09:00", "18:00"]],
    # rows: new order, needs review, escalation, call back booked, email failed; columns: email, text, phone call
    "alerts": [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 1, 0], [1, 0, 0]],
    "roles": ["Owner"],
    "invites": [],
    "team": [],
}
ALERT_ROWS = {"new_order": 0, "needs_review": 1, "escalation": 2, "callback": 3, "email_failed": 4}


def owner_name(conn: Connection | None = None) -> str:
    """Full name of the studio owner (the first owner account), as the website's chat shows it."""
    sql = "SELECT name FROM users WHERE role = 'Owner' ORDER BY id LIMIT 1"
    row = conn.execute(sql).fetchone() if conn else db.one_row(sql)
    if not row:
        from ..config import get_settings
        row = {"name": get_settings().admin_name}
    return (row["name"] or "").strip() or "The team"


def owner_first_name(conn: Connection | None = None) -> str:
    """First name of the studio owner, used to sign replies Fin drafts."""
    return owner_name(conn).split()[0]


def get(key: str, conn: Connection | None = None) -> dict:
    sql = "SELECT value FROM app_settings WHERE key = %s"
    row = conn.execute(sql, (key,)).fetchone() if conn else db.one_row(sql, (key,))
    if row:
        return row["value"]
    return dict(DEFAULT_BUSINESS) if key == "business" else {}


def put(key: str, value: dict, by: str, conn: Connection | None = None) -> None:
    sql = """INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES (%s, %s, %s, now())
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()"""
    if conn:
        conn.execute(sql, (key, db.jsonb(value), by))
    else:
        db.run(sql, (key, db.jsonb(value), by))


def alert_on(kind: str, channel: int = 0) -> bool:
    alerts = get("business").get("alerts") or DEFAULT_BUSINESS["alerts"]
    row = ALERT_ROWS[kind]
    try:
        return bool(alerts[row][channel])
    except (IndexError, TypeError):
        return channel == 0


def business_days() -> list:
    return get("business").get("days") or DEFAULT_BUSINESS["days"]
