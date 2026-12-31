"""Calls in the phone app after they end: the list in the account, and the page that shows what Fin wrote down.

An order taken on a call in the app is a draft (calls.draft) until the customer has read it and taps "Send to the team":
  {"items": [{"code": "WEB-003", "qty": 1}], "business": "...", "live_by": "...", "notes": "...", "delivery": "...",
   "details": [["Payments in the shop", "Card and cash on delivery"]]}
"delivery" is only there when the customer wrote their own; otherwise it comes from the price list.
"""
from .. import db
from ..timefmt import now
from . import app_orders, callbacks, orders, settings_store
from . import email as mail

KEPT_ROWS = [("business", "For"), ("delivery", "Delivery"), ("live_by", "Live by"), ("notes", "Notes")]


class CallError(Exception):
    """Said to the customer as it is. `code` is the HTTP status."""

    def __init__(self, text: str, code: int = 409):
        super().__init__(text)
        self.code = code


def _tag(r: dict) -> str:
    if r["order_number"] or (r["draft"] or {}).get("items"):
        return "Order"
    if r["outcome"] == "Call back booked":
        return "Call back"
    if r["outcome"] == "Handed to a person":
        return "Team"
    return "Update" if (r["analysis"] or {}).get("checked_order") else "Question"


def _own(c, user: dict, ref: str, lock: bool = False) -> dict:
    r = c.execute("SELECT * FROM calls WHERE ref = %s AND user_id = %s" + (" FOR UPDATE" if lock else ""), (ref, user["id"])).fetchone()
    if not r:
        raise CallError("That call is not on this account.", 404)
    return r


# somebody said something: a call that was hung up during the hello is nothing to look back at
SAID = "EXISTS (SELECT 1 FROM jsonb_array_elements(transcript) t WHERE t->>1 IN ('u', 'p'))"


def history(user: dict) -> list[dict]:
    rows = db.all_rows(f"""SELECT ref, title, started_at, duration_sec, order_number, draft, outcome, analysis FROM calls
                           WHERE user_id = %s AND status = 'ended' AND {SAID} ORDER BY started_at DESC LIMIT 50""", (user["id"],))
    return [{"ref": r["ref"], "title": r["title"] or "Call with Fin", "at": r["started_at"], "secs": r["duration_sec"], "tag": _tag(r),
             "unsent": bool((r["draft"] or {}).get("items")) and not r["order_number"]} for r in rows]


def _days_words(days: int | None) -> str:
    return f"About {days} working days" if days else "Set with a person"


def _draft(c, d: dict) -> dict | None:
    """The order Fin wrote down, priced from today's price list."""
    codes = [i["code"] for i in d.get("items") or []]
    rows = {s["code"]: s for s in c.execute("SELECT code, name, area, price_cents, days, availability FROM services WHERE code = ANY(%s)", (codes,))}
    items = [(rows[i["code"]], int(i.get("qty") or 1)) for i in d.get("items") or [] if i["code"] in rows]
    if not items:
        return None
    lines = [app_orders._line(s, q) for s, q in items]
    days = max((app_orders._days(s, q) or 0 for s, q in items), default=0)
    values = {"business": d.get("business", ""), "delivery": d.get("delivery") or _days_words(days), "live_by": d.get("live_by", ""), "notes": d.get("notes", "")}
    out_rows = [{"k": k, "l": label, "v": values[k]} for k, label in KEPT_ROWS]
    out_rows += [{"k": f"d{i}", "l": label, "v": v} for i, (label, v) in enumerate(d.get("details") or [])]
    return {"code": items[0][0]["code"], "area": items[0][0]["area"], "title": app_orders.title([{"name": n} for n, *_ in lines]),
            "items": [{"code": s["code"], "name": orders.line_name({"name": app_orders.short_name(n), "amount": amount}), "cents": cents}
                      for (s, _), (n, cents, amount) in zip(items, lines)],
            "rows": out_rows, "cents": sum(cents or 0 for _, cents, _ in lines), "quote": any(cents is None for _, cents, _ in lines), "days": days or None}


WHO = {"a": "fin", "u": "you", "p": "team"}


def summary(user: dict, ref: str) -> dict:
    with db.tx() as c:
        r = _own(c, user, ref)
        draft = _draft(c, r["draft"] or {})
        audio = c.execute("SELECT 1 AS x FROM call_audio WHERE call_ref = %s", (ref,)).fetchone()
        booked = c.execute("SELECT id, slot_at, way FROM callbacks WHERE call_ref = %s AND user_id = %s AND status = 'booked' ORDER BY id DESC LIMIT 1",
                           (ref, user["id"])).fetchone()
        owner = settings_store.owner_first_name(c)
    return {"ref": ref, "title": r["title"] or "Call with Fin", "at": r["started_at"], "secs": r["duration_sec"], "tag": _tag(r),
            "live": r["status"] == "live", "summary": r["summary"] or "", "draft": draft, "order": r["order_number"], "owner": owner,
            "lines": [{"who": WHO[t[1]], "t": t[2]} for t in (r["transcript"] or []) if len(t) > 2 and t[1] in WHO and t[2].strip()],
            "rating": r["rating"], "recording": bool(audio),
            "callback": {"ref": callbacks.reference(booked["id"]), "slot": booked["slot_at"], "way": booked["way"]} if booked else None}


def edit(user: dict, ref: str, rows: dict[str, str]) -> dict:
    """"Edit" next to a line of the order: what the customer typed replaces what Fin heard."""
    with db.tx() as c:
        r = _own(c, user, ref, lock=True)
        d = dict(r["draft"] or {})
        if r["order_number"]:
            raise CallError("This order is with the team already. Write to them in the chat to change it.")
        if not d.get("items"):
            raise CallError("There is no order on this call to change.")
        for k, v in rows.items():
            v = " ".join(v.split())[:300]
            if k in dict(KEPT_ROWS):
                d[k] = v
            elif k[:1] == "d" and k[1:].isdigit() and int(k[1:]) < len(d.get("details") or []):
                d["details"][int(k[1:])][1] = v
            else:
                raise CallError("That line can't be changed.", 422)
        c.execute("UPDATE calls SET draft = %s WHERE id = %s", (db.jsonb(d), r["id"]))
    return summary(user, ref)


def send(user: dict, ref: str) -> dict:
    """"Send to the team": the draft becomes an order. A second tap gets the same order back."""
    with db.tx() as c:
        r = _own(c, user, ref, lock=True)
        d = r["draft"] or {}
        if not r["order_number"]:
            if not d.get("items"):
                raise CallError("There is no order on this call to send.")
            services = app_orders._services(c, [i["code"] for i in d["items"]])
            qty = [int(i.get("qty") or 1) for i in d["items"]]
            items = [app_orders._line(s, q) for s, q in zip(services, qty)]
            days = max(app_orders._days(s, q) or 0 for s, q in zip(services, qty))
            brief = {k: d[k] for k in ("live_by", "notes") if d.get(k)}
            if days:
                brief["days"] = days
            if d.get("details"):
                brief["details"] = [x for x in d["details"] if x[1]]
            force = ""
            if d.get("delivery") and d["delivery"] != _days_words(days):
                brief["delivery"] = d["delivery"]
                force = f'The customer wrote "{d["delivery"][:80]}" for the delivery. Check it before you confirm.'
            o = orders.create_order(c, name=user["name"] or r["caller_name"] or "App customer", source="App", items=items, email=user["email"],
                                    phone=user["phone"] or None, business=d.get("business") or None, brief=brief, call_ref=ref, force_review=force,
                                    actor="Fin", user_id=user["id"])
            mail.order_emails(c, o, orders.items_for(c, [o["id"]])[o["id"]])
            r = c.execute("UPDATE calls SET order_number = %s, outcome = 'Order taken' WHERE id = %s RETURNING *", (o["number"], r["id"])).fetchone()
            if d.get("business") and not user["business"]:
                c.execute("UPDATE app_users SET business = %s WHERE id = %s", (d["business"], user["id"]))
    return {"number": r["order_number"]}


UNHAPPY = 3     # "A person will read this call to see what went wrong."


def rate(user: dict, ref: str, stars: int) -> None:
    with db.tx() as c:
        r = _own(c, user, ref, lock=True)
        c.execute("UPDATE calls SET rating = %s WHERE id = %s", (stars, r["id"]))
        if stars > UNHAPPY or (r["rating"] or 5) <= UNHAPPY:
            return   # a good call, or the team has it already
        name = user["name"] or user["email"]
        first, me = name.split(" ")[0], settings_store.owner_first_name(c)
        c.execute("""INSERT INTO inbox_messages (kind, name, phone, email, contact, body, facts, replies, data, order_number)
                     VALUES ('Message', %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                  (name, user["phone"] or None, user["email"], user["email"],
                   f"Gave a call with Fin {stars} of 5 stars and was told a person will read it. {r['summary'] or ''}".strip(),
                   db.jsonb([["About", "A call that went badly"], ["Came from", "Rating in the app"], ["Call", ref]]),
                   db.jsonb([f"Hi {first}, I read your call with Fin and I'm sorry it did not go well. What did you need? {me}",
                             f"Hi {first}, thank you for telling us. I have looked at the call and will put it right. {me}"]),
                   db.jsonb({"ini": "".join(w[0] for w in name.split()[:2]).upper() or "?", "app_user": user["id"], "call_ref": ref}),
                   r["order_number"]))


def delete_recording(user: dict, ref: str) -> None:
    with db.tx() as c:
        r = _own(c, user, ref, lock=True)
        c.execute("DELETE FROM call_audio WHERE call_ref = %s", (ref,))
        c.execute("UPDATE calls SET analysis = (analysis - 'recording') || %s WHERE id = %s",
                  (db.jsonb({"recording_deleted": now().isoformat()}), r["id"]))
