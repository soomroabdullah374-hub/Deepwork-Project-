"""Settings edited in the dashboard (agent, business, website), stored as JSON in app_settings."""
import re

from psycopg import Connection

from .. import db
from ..config import get_settings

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


# The design's sample number. The website starts with it until the owner sets theirs on the Website screen.
DESIGN_PHONE = "+92 21 0000 0000"


def pretty_phone(n: str) -> str:
    """'+922100000000' -> '+92 21 0000 0000', '+923005550101' -> '+92 300 555 0101'; other numbers as they are.
    The dashboard's Settings screen writes numbers the same way."""
    d = re.sub(r"[^\d+]", "", n or "")
    m = re.fullmatch(r"\+92(3\d\d)(\d{3})(\d{4})", d) or re.fullmatch(r"\+92(\d\d)(\d{4})(\d{4})", d)
    return "+92 " + " ".join(m.groups()) if m else (n or "")


def public_phone(website: dict | None = None, conn: Connection | None = None) -> str:
    """The studio's phone number for customers: the one set on the Website screen or, while that is still the design's
    sample number, the Twilio number Fin answers. Empty when there is neither: people then call in the app."""
    w = website if website is not None else get("website", conn)
    p = str(w.get("phone") or "").strip()
    twilio = get_settings().twilio_phone_number
    if (not p or p == DESIGN_PHONE) and twilio:
        return pretty_phone(twilio)
    return "" if p == DESIGN_PHONE else p


def order_limit_cents(conn: Connection | None = None) -> int:
    """Orders over this total wait for a person: rule E8 (Large order) on the Agent screen, or AUTO_ORDER_LIMIT_CENTS
    if the rule has no amount."""
    rules = get("agent", conn).get("rules") or []
    v = next((r.get("value") for r in rules if isinstance(r, dict) and r.get("code") == "E8"), None)
    if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0:
        return int(round(v * 100))
    return get_settings().auto_order_limit_cents
