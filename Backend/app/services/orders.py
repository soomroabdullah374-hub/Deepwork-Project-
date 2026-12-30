"""Orders: numbering, creation, status changes and the public tracking view."""
import re
from datetime import date

from psycopg import Connection

from .. import db
from ..config import get_settings
from . import settings_store
from ..timefmt import day_month, day_month_year, hhmm, day_offset, now, today_local

STATUSES = ["New", "Needs review", "Confirmed", "In progress", "In review", "Delivered", "Cancelled"]
# Stage on the tracking page: 0 received, 1 confirmed, 2 being made, 3 ready for review, 4 delivered
STAGE = {"New": 0, "Needs review": 0, "Confirmed": 1, "In progress": 2, "In review": 3, "Delivered": 4, "Cancelled": 0}
HEADLINE = ["We have your order", "Your order is confirmed", "We are building it", "Ready for your review", "Delivered"]
VIA = {"Phone": "Phone call with Fin", "Website": "Web request", "Email": "Email", "App": "The DeepWork app"}
NO_NAME = {"Phone caller", "App customer"}   # orders whose customer never said a name
PAID = ["Marked as not paid", "Deposit received", "Paid in full"]   # by paid_state


def money(cents: int | None) -> str:
    if cents is None:
        return "Quote"
    dollars = cents / 100
    return "$" + (f"{dollars:,.0f}" if dollars == int(dollars) else f"{dollars:,.2f}")


def next_number(conn: Connection) -> str:
    n = conn.execute("SELECT nextval('order_number_seq') AS n").fetchone()["n"]
    return f"DW-{today_local().year}-{n:04d}"


def review_reason(items: list[tuple[str, int | None]], rush: bool = False, conn: Connection | None = None) -> str:
    total = sum(p or 0 for _, p in items)
    if any(p is None for _, p in items):
        return "Includes custom work that a person must quote."
    limit = settings_store.order_limit_cents(conn)   # rule E8 on the Agent screen
    if total > limit:
        return "The total is over the $%s limit for automatic orders." % f"{limit // 100:,}"
    if rush:
        return "The customer asked for a rush date."
    return ""


def create_order(conn: Connection, *, name: str, source: str, items: list[tuple], email: str | None = None,
                 phone: str | None = None, business: str | None = None, brief: dict | None = None, call_ref: str | None = None,
                 force_review: str = "", rush: bool = False, actor: str = "Fin", user_id: int | None = None) -> dict:
    """`items`: (service, price in cents or None for a quote), with how much of it as a third part where that counts
    ("12 minutes"); the price is then for all of it."""
    number = next_number(conn)
    reason = force_review or review_reason([i[:2] for i in items], rush, conn)
    status = "Needs review" if reason else "New"
    # the owner looks after new orders; the confirmation email and the tracking page name them
    row = conn.execute(
        """INSERT INTO orders (number, customer_name, email, phone, business, source, status, review_reason, call_ref, brief, coordinator, user_id)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING *""",
        (number, name, email, phone, business, source, status, reason, call_ref, db.jsonb(brief or {}), settings_store.owner_name(conn), user_id),
    ).fetchone()
    for i, (iname, cents, *amount) in enumerate(items):
        conn.execute("INSERT INTO order_items (order_id, position, name, price_cents, amount) VALUES (%s, %s, %s, %s, %s)",
                     (row["id"], i, iname, cents, amount[0] if amount else ""))
    created_text = {"Phone": "Order taken by Fin on a phone call", "Website": "Request sent through the website", "Email": "Order received by email",
                    "App": "Order taken by Fin on a call in the app" if call_ref else "Request sent through the app"}[source]
    conn.execute("INSERT INTO order_events (order_id, kind, to_status, text, actor) VALUES (%s, 'created', %s, %s, %s)",
                 (row["id"], status, created_text, actor))
    if reason:
        conn.execute("INSERT INTO order_events (order_id, kind, from_status, to_status, text, actor) VALUES (%s, 'status', 'New', 'Needs review', %s, %s)",
                     (row["id"], reason, actor))
    return row


def items_for(conn: Connection, order_ids: list[int]) -> dict[int, list[dict]]:
    out: dict[int, list[dict]] = {i: [] for i in order_ids}
    if not order_ids:
        return out
    for it in conn.execute("SELECT order_id, name, price_cents, amount FROM order_items WHERE order_id = ANY(%s) ORDER BY order_id, position", (order_ids,)):
        out[it["order_id"]].append(it)
    return out


def line_name(item: dict) -> str:
    """"YouTube Video Edit, 12 minutes"."""
    return item["name"] + (f", {item['amount']}" if item.get("amount") else "")


def total_cents(items: list[dict]) -> int:
    return sum(i["price_cents"] or 0 for i in items)


def has_quote(items: list[dict]) -> bool:
    return any(i["price_cents"] is None for i in items)


def move(conn: Connection, number: str, to_status: str, actor: str) -> dict | None:
    if to_status not in STATUSES:
        raise ValueError("Unknown status")
    o = conn.execute("SELECT * FROM orders WHERE number = %s FOR UPDATE", (number,)).fetchone()
    if not o:
        return None
    if o["status"] == to_status:
        return o
    due = o["due_date"]
    if due is None and to_status in ("Confirmed", "In progress"):
        # Set a due date from the days the customer was shown, or the slowest service in the order (catalogue days),
        # plus two for review
        d = (o["brief"] or {}).get("days") or conn.execute(
            """SELECT coalesce(max(s.days), 7) AS days FROM order_items i
               LEFT JOIN services s ON lower(s.name) = lower(i.name) OR lower(s.name) LIKE lower(i.name) || ' (%%'
               WHERE i.order_id = %s""", (o["id"],)).fetchone()["days"]
        conn.execute("UPDATE orders SET due_date = (now() AT TIME ZONE %s)::date + %s WHERE id = %s",
                     (get_settings().timezone, int(d) + 2, o["id"]))
    o2 = conn.execute("UPDATE orders SET status = %s, updated_at = now() WHERE id = %s RETURNING *", (to_status, o["id"])).fetchone()
    conn.execute("INSERT INTO order_events (order_id, kind, from_status, to_status, text, actor) VALUES (%s, 'status', %s, %s, %s, %s)",
                 (o["id"], o["status"], to_status, "Moved to " + to_status, actor))
    return o2


def first_name(name: str) -> str:
    name = (name or "").strip()
    return "there" if name in NO_NAME else name.split(" ")[0] or "there"


LINK = re.compile(r"https://[^\s<>\"']+")


def latest_link(conn: Connection, order_id: int) -> str | None:
    """The newest https link the team put in a note on this order: the first version to review, or the finished files."""
    for r in conn.execute("SELECT text FROM order_events WHERE order_id = %s AND kind = 'note' AND actor <> 'Fin' ORDER BY created_at DESC, id DESC",
                          (order_id,)):
        m = LINK.search(r["text"])
        if m:
            return m.group(0).rstrip(".,;:!?)")
    return None


def _updated_label(dt) -> str:
    off = day_offset(dt)
    if off == 0:
        return "today at " + hhmm(dt)
    if off == 1:
        return "yesterday at " + hhmm(dt)
    return day_month(dt) + " at " + hhmm(dt)


def tracking_view(number: str) -> dict | None:
    """The shape the website's order tracker shows. Only the customer's first name leaves the server."""
    number = number.strip().upper()
    with db.tx() as c:
        o = c.execute("SELECT * FROM orders WHERE number = %s", (number,)).fetchone()
        if not o or o["status"] == "Cancelled":
            return None
        items = items_for(c, [o["id"]])[o["id"]]
        events = c.execute("SELECT kind, to_status, created_at FROM order_events WHERE order_id = %s ORDER BY created_at", (o["id"],)).fetchall()
        last = c.execute("SELECT max(created_at) AS t FROM order_events WHERE order_id = %s", (o["id"],)).fetchone()["t"]
    stage = STAGE[o["status"]]
    times = ["", "", "", "", ""]
    times[0] = day_month(o["created_at"])
    for ev in events:
        if ev["to_status"] in STAGE and STAGE[ev["to_status"]] > 0:
            times[STAGE[ev["to_status"]]] = day_month(ev["created_at"])
    for i in range(stage + 1, 5):  # a step moved back: hide later dates
        times[i] = ""
    due: date | None = o["due_date"]
    return {
        "name": first_name(o["customer_name"]),
        "items": [[i["name"], (i["price_cents"] or 0) // 100 if i["price_cents"] is not None else None] for i in items],
        "stage": stage,
        "via": VIA[o["source"]],
        "placed": day_month_year(o["created_at"]),
        "coord": o["coordinator"],
        "due": day_month_year(due) if due else "Set when confirmed",
        "updated": _updated_label(last or o["updated_at"]),
        "times": times,
        "headline": o["headline"] or HEADLINE[stage],
        "status": o["status"],
    }
