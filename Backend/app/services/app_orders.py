"""Orders in the phone app: the customer's own list, what changed lately, and new requests sent from the app."""
import math
import re
from datetime import date, timedelta

from .. import db
from ..timefmt import now, today_local
from . import email as mail
from . import fin_voice, orders, push, settings_store

# The app's five steps: 0 order confirmed, 1 kick-off call, 2 in progress, 3 your review, 4 delivered; 5 means done.
STEP = orders.STAGE | {"Delivered": 5}
REACHED = {"Confirmed": 1, "In progress": 2, "In review": 3, "Delivered": 4}
NEWS = {"Confirmed": "Your order is confirmed", "In progress": "The team has started work on it",
        "In review": "The first version is ready for your review", "Delivered": "Delivered. Everything is handed over"}
PAID_NEWS = {"Deposit received": "Half payment received, thank you", "Paid in full": "Final payment received, thank you"}
REQUESTS_A_DAY = 20     # from one account


class BadRequest(Exception):
    """Said to the customer as it is. `code` is the HTTP status."""

    def __init__(self, text: str, code: int = 422):
        super().__init__(text)
        self.code = code


def short_name(name: str) -> str:
    """"Short-form Reel Pack (5)" -> "Short-form Reel Pack"."""
    return re.sub(r"\s*\(.*\)$", "", name)


def title(items: list[dict]) -> str:
    names = [short_name(i["name"]) for i in items if not i["name"].startswith("Rush delivery")]
    if len(names) > 2:
        return f"{names[0]} and {len(names) - 1} more"
    return " and ".join(names) or "Your project"


def _area(c) -> dict:
    out = {}
    for s in c.execute("SELECT code, name, area FROM services"):
        out[s["name"].lower()] = out[short_name(s["name"]).lower()] = (s["code"], s["area"])
    return out


def _events(c, ids: list[int]) -> dict[int, list[dict]]:
    out: dict[int, list[dict]] = {i: [] for i in ids}
    if ids:
        for e in c.execute("""SELECT id, order_id, kind, to_status, text, actor, created_at FROM order_events
                              WHERE order_id = ANY(%s) ORDER BY created_at, id""", (ids,)):
            out[e["order_id"]].append(e)
    return out


def _view(c, o: dict, items: list[dict], events: list[dict], areas: dict) -> dict:
    step = STEP[o["status"]]
    done = min(step, 4)
    at: list = [o["created_at"], None, None, None, None]
    for e in events:
        if e["kind"] in ("created", "status") and e["to_status"] in REACHED:
            at[REACHED[e["to_status"]]] = e["created_at"]
    at = [t if i <= done else None for i, t in enumerate(at)]   # a step moved back: later dates no longer count
    note = next((e for e in reversed(events) if e["kind"] == "note" and e["actor"] != "Fin"), None)
    due: date | None = o["due_date"]
    review = max(due - timedelta(days=2), today_local() + timedelta(days=1)) if due and step < 3 else None
    last = events[-1]["actor"] if events else ""
    total = orders.total_cents(items)
    left = mail.balance_cents(o, items)
    first = next((i["name"] for i in items), "")
    code, area = areas.get(first.lower()) or areas.get(short_name(first).lower()) or ("", "More")
    return {
        "number": o["number"], "mine": True, "name": title(items), "code": code, "area": area,
        "items": [{"name": orders.line_name({**i, "name": short_name(i["name"])}), "cents": i["price_cents"]} for i in items],
        "status": o["status"], "step": step, "at": at, "due": due, "review": review, "updated": events[-1]["created_at"] if events else o["updated_at"],
        "updated_by": last if last not in ("Fin", "Website", "The app", o["customer_name"]) else "",
        "note": {"text": note["text"], "by": note["actor"], "at": note["created_at"]} if note else None,
        "coordinator": o["coordinator"], "total": total, "quote": orders.has_quote(items), "paid": total - left, "left": left,
        "paid_state": o["paid_state"], "pay": o["payment_method"], "files": orders.latest_link(c, o["id"]) if step >= 3 else None, "call": o["call_ref"],
    }


def mine(user: dict) -> dict:
    """Everything the Orders tab shows. A cancelled order stays in the list for a month, so it does not just vanish."""
    with db.tx() as c:
        rows = c.execute("""SELECT * FROM orders WHERE user_id = %s AND (status <> 'Cancelled' OR updated_at > now() - interval '30 days')
                            ORDER BY created_at DESC LIMIT 100""", (user["id"],)).fetchall()
        ids = [r["id"] for r in rows]
        items, events, areas = orders.items_for(c, ids), _events(c, ids), _area(c)
        views = [_view(c, r, items[r["id"]], events[r["id"]], areas) for r in rows]
    feed = []
    for r, v in zip(rows, views):
        for e in events[r["id"]]:
            n = _news(e)
            if n and r["status"] != "Cancelled":
                feed.append({"id": e["id"], "kind": n[0], "text": n[1], "order": r["number"], "name": v["name"], "at": e["created_at"],
                             "new": e["created_at"] > user["updates_seen_at"]})
    feed.sort(key=lambda x: (x["at"], x["id"]), reverse=True)   # a step and its note are saved in the same moment
    return {"orders": views, "updates": feed[:12], "new": sum(1 for x in feed if x["new"])}


def _news(e: dict) -> tuple[str, str] | None:
    """What a line in the order's history says in the customer's feed, if anything."""
    if e["kind"] == "note" and e["actor"] != "Fin":
        return "note", e["text"]
    if e["kind"] == "payment" and e["text"] in PAID_NEWS:
        return "payment", PAID_NEWS[e["text"]]
    if e["kind"] == "status" and e["to_status"] in NEWS:
        return {"In review": "review", "Delivered": "delivered"}.get(e["to_status"], "status"), NEWS[e["to_status"]]
    return None


def notify(c, o: dict, text: str) -> None:
    """Tell the customer's phone about a step, a payment or a note on their order (when they have the app)."""
    if o["user_id"]:
        push.queue(c, o["user_id"], "update", title(orders.items_for(c, [o["id"]])[o["id"]]), text, "/order/" + o["number"])


def seen(user: dict) -> None:
    db.run("UPDATE app_users SET updates_seen_at = now() WHERE id = %s", (user["id"],))


def find(user: dict, text: str) -> dict | None:
    """"Track any order by its number": one of their own by its last digits, or any order by its full number. An order
    that is not theirs shows what the website's tracker shows everyone who has the number, without payments."""
    k = re.sub(r"[^A-Z0-9-]", "", text.upper())
    m = re.fullmatch(r"(?:DW-?)?(\d{4})-?(\d{4})", k)
    number = f"DW-{m.group(1)}-{m.group(2)}" if m else None
    with db.tx() as c:
        o = None
        if number:
            o = c.execute("SELECT * FROM orders WHERE number = %s", (number,)).fetchone()
        elif re.fullmatch(r"(?:DW-)?\d{2,4}", k):
            o = c.execute("SELECT * FROM orders WHERE user_id = %s AND number LIKE %s ORDER BY created_at DESC LIMIT 1",
                          (user["id"], "%" + k.removeprefix("DW-"))).fetchone()
        if not o:
            return None
        own = o["user_id"] == user["id"]
        if not own and o["status"] == "Cancelled":
            return None
        v = _view(c, o, orders.items_for(c, [o["id"]])[o["id"]], _events(c, [o["id"]])[o["id"]], _area(c))
    if not own:
        v |= {"mine": False, "paid": None, "left": None, "paid_state": None, "pay": "", "files": None, "call": None}
    return v


# ---------------------------------------------------------------- requests sent from the app

# Services sold by the piece: the most at once, how many days each one after the first adds, and the words for them
UNITS = {
    "AI-003": (10, 3, "workflow", "workflows"), "DS-004": (6, 3, "report", "reports"), "VID-001": (8, 2, "pack", "packs"),
    "VID-002": (60, 0.25, "minute", "minutes"), "VID-004": (12, 1, "episode", "episodes"), "ANI-001": (5, 5, "minute", "minutes"),
    "ANI-003": (5, 3, "pack", "packs"), "GFX-002": (4, 2, "kit", "kits"), "GFX-003": (3, 3, "deck", "decks"),
    "MOR-001": (6, 5, "set", "sets"), "MOR-002": (5, 2, "website", "websites"), "MOR-003": (24, 0, "month", "months"),
    "MOR-004": (40, 0, "hour", "hours"),
}
ONGOING = {"MOR-003", "MOR-004"}        # care by the month and hours with an engineer have no delivery date
PROJECT_QTY = {"VID-002": 12}           # the project form prices a YouTube edit as a usual 12-minute video


def _line(service: dict, qty: int = 1) -> tuple:
    unit = UNITS.get(service["code"])
    if not unit or service["price_cents"] is None:
        return (service["name"], service["price_cents"], "")
    qty = max(1, min(unit[0], qty))
    return (service["name"], service["price_cents"] * qty, f"{qty} {unit[2] if qty == 1 else unit[3]}")


def _days(service: dict, qty: int = 1) -> int | None:
    if not service["days"] or service["code"] in ONGOING:
        return None
    unit = UNITS.get(service["code"])
    return service["days"] + (math.ceil((max(1, min(unit[0], qty)) - 1) * unit[1]) if unit else 0)


def _services(c, codes: list[str]) -> list[dict]:
    rows = {r["code"]: r for r in c.execute("SELECT code, name, area, price_cents, days, availability FROM services WHERE code = ANY(%s)", (codes,))}
    missing = [k for k in codes if k not in rows]
    if missing:
        raise BadRequest("That service is not on our list any more. Pull down to refresh.", 404)
    paused = [short_name(rows[k]["name"]) for k in codes if rows[k]["availability"] == "paused"]
    if paused:
        raise BadRequest(f"We are not taking new orders for {paused[0]} right now. Ask Fin what else could work.", 409)
    return [rows[k] for k in codes]


def _place(c, user: dict, items: list[tuple], brief: dict, **more) -> dict:
    """Save the request once: a second tap on the button within two minutes gets the same order back."""
    c.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (f"app-request:{user['id']}",))
    same = c.execute("""SELECT * FROM orders WHERE user_id = %s AND source = 'App' AND brief = %s AND created_at > now() - interval '2 minutes'
                        ORDER BY id DESC LIMIT 1""", (user["id"], db.jsonb(brief))).fetchone()
    if same:
        return same
    n = c.execute("SELECT count(*) AS n FROM orders WHERE user_id = %s AND source = 'App' AND created_at > now() - interval '1 day'",
                  (user["id"],)).fetchone()["n"]
    if n >= REQUESTS_A_DAY:
        raise BadRequest("That is a lot of requests for one day. Talk to a person instead, and we will sort it out together.", 409)
    o = orders.create_order(c, name=user["name"] or "App customer", source="App", items=items, email=user["email"], phone=user["phone"] or None,
                            brief=brief, actor=user["name"] or "The app", user_id=user["id"], **more)
    mail.order_emails(c, o, orders.items_for(c, [o["id"]])[o["id"]])
    return o


def request_service(user: dict, code: str, qty: int = 1, addons: list[str] | None = None) -> dict:
    """"Request" on a service's page: that service, as many as they picked, and the add-ons they ticked."""
    addons = [a for a in dict.fromkeys(addons or []) if a != code][:6]
    with db.tx() as c:
        main, *extra = _services(c, [code, *addons])
        items = [_line(main, qty)] + [_line(x) for x in extra]
        days = _days(main, qty)
        brief = {"asked_for": orders.line_name({"name": short_name(main["name"]), "amount": items[0][2]})}
        if extra:
            brief["with"] = [short_name(x["name"]) for x in extra]
        if days:
            brief["days"] = days    # "Ready in about 8 working days": the due date keeps to it (orders.move)
        o = _place(c, user, items, brief, business=user["business"] or None)
    return {"number": o["number"], "status": o["status"]}


BUDGETS = ["Under $500", "$500 to $2,000", "$2,000 to $5,000", "Over $5,000", "Not sure yet"]
TIMINGS = ["As soon as you can", "Within a month", "In two to three months", "No deadline"]
UPDATES = {"app": "In the app", "email": "Email", "whatsapp": "WhatsApp"}


def request_project(user: dict, *, services: list[str], business: str, about: str, budget: int, when: int, updates: list[str], phone: str = "") -> dict:
    """"Start a project": a person reads it and sends a written quote."""
    codes = list(dict.fromkeys(services))
    business, phone = " ".join(business.split())[:120], " ".join(phone.split())[:40]
    if "whatsapp" in updates and len(re.sub(r"\D", "", phone or user["phone"])) < 10:
        raise BadRequest("Add your WhatsApp number with at least 10 digits, or pick another way to get updates.")
    with db.tx() as c:
        rows = _services(c, codes)
        items = [_line(s, PROJECT_QTY.get(s["code"], 1)) for s in rows]
        brief = {"making": [short_name(s["name"]) for s in rows], "about": about.strip(), "budget": BUDGETS[budget], "timing": TIMINGS[when],
                 "updates": ", ".join(UPDATES[u] for u in UPDATES if u in updates) or UPDATES["app"]}
        if phone and phone != user["phone"] or business and not user["business"]:
            user = c.execute("""UPDATE app_users SET phone = coalesce(nullif(%s, ''), phone), business = CASE WHEN business = '' THEN %s ELSE business END
                                WHERE id = %s RETURNING *""", (phone, business, user["id"])).fetchone()
        quote = any(cents is None for _, cents, _ in items)
        o = _place(c, user, items, brief, business=business or None, force_review="Includes custom work that a person must quote." if quote else
                   "Sent through the app's project form. A person confirms the scope and sends a written quote.")
    return {"number": o["number"], "status": o["status"]}


# ---------------------------------------------------------------- the home screen

def _recent(c, user: dict) -> list[dict]:
    """"Recent with Fin": the last calls, booked call backs and the last thing asked in the chat, newest first."""
    out = []
    for r in c.execute("""SELECT ref, title, started_at, duration_sec FROM calls WHERE user_id = %s AND status = 'ended'
                          AND EXISTS (SELECT 1 FROM jsonb_array_elements(transcript) t WHERE t->>1 IN ('u', 'p'))
                          ORDER BY started_at DESC LIMIT 3""", (user["id"],)):
        out.append({"kind": "call", "ref": r["ref"], "title": r["title"] or "Call with Fin", "at": r["started_at"], "secs": r["duration_sec"]})
    for r in c.execute("""SELECT id, topic, slot_at, created_at FROM callbacks WHERE user_id = %s AND status = 'booked' AND slot_at > now()
                          ORDER BY slot_at LIMIT 2""", (user["id"],)):
        out.append({"kind": "callback", "id": r["id"], "title": r["topic"], "slot": r["slot_at"], "at": r["created_at"],
                    "with": settings_store.owner_first_name(c)})
    m = c.execute("""SELECT m.content, m.created_at FROM chat_messages m JOIN chat_sessions s ON s.id = m.session_id
                     WHERE s.user_id = %s AND m.role = 'user' ORDER BY m.id DESC LIMIT 1""", (user["id"],)).fetchone()
    if m:
        out.append({"kind": "chat", "title": m["content"][:80], "at": m["created_at"]})
    return sorted(out, key=lambda x: x["at"], reverse=True)[:3]


def reply_seconds(c) -> float | None:
    """How long Fin took to answer on calls this week, on average. None when there were no calls."""
    r = c.execute("""SELECT avg((analysis->>'reply_ms')::numeric) AS ms FROM calls
                     WHERE started_at > now() - interval '7 days' AND coalesce((analysis->>'reply_ms')::numeric, 0) > 0""").fetchone()
    return round(float(r["ms"]) / 1000, 1) if r["ms"] else None


def home(user: dict) -> dict:
    out = mine(user)
    active = [v for v in out["orders"] if v["step"] < 5 and v["status"] != "Cancelled"]
    # the order that moved last is the one people come to see
    active.sort(key=lambda v: v["updated"], reverse=True)
    with db.tx() as c:
        recent, reply = _recent(c, user), reply_seconds(c)
    return {"name": user["name"], "new": out["new"], "order": active[0] if active else None, "active": len(active), "recent": recent,
            "fin": {"reply": reply, "on": fin_voice.answering()}, "at": now()}
