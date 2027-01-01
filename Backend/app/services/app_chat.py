"""Typing to Fin in the phone app: one chat for each customer, kept on the server so it is the same on a new phone.

Fin answers from the price list, the knowledge base and the customer's own orders. What Fin can't answer, and anyone who
asks for a person, goes to the team's inbox; the reply written there lands in this chat.
"""
import re
import time
from datetime import datetime

from fastapi.concurrency import run_in_threadpool

from .. import db
from ..config import get_settings
from ..timefmt import day_offset, local, now
from . import app_orders, app_users, assistant, knowledge, orders, push, settings_store
from . import email as mail

CHIPS = ["Track my order", "Talk to a person", "Book a call back", "Start a project", "Do you work weekends?"]
PAGE = 40
LONG_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
LONG_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
AT_STEP = ["waiting for the team to confirm it", "the kick-off", "the build", "your review", "delivery"]

BOOK = {"t": "Book a call back", "to": "/callback"}
START = {"t": "Start a project", "to": "/request"}
ORDERS = {"t": "See your orders", "to": "/orders"}


def _ago(t: datetime) -> str:
    mins = int((now() - t).total_seconds() // 60)
    if mins < 2:
        return "just now"
    if mins < 60:
        return f"{mins} minutes ago"
    off = day_offset(t)
    if off == 0 or mins < 600:
        h = mins // 60
        return f"{h} hour{'s' if h > 1 else ''} ago"
    return "yesterday" if off == 1 else f"{off} days ago"


def _day(d) -> str:
    return f"{d.day} {LONG_MONTHS[d.month - 1]}"


def open_days() -> str:
    """"Monday to Saturday", from the opening hours in Settings."""
    days = [i for i, (on, *_) in enumerate(settings_store.business_days()) if on]
    if len(days) == 7:
        return "every day"
    runs: list[list[int]] = []
    for i in days:
        if runs and runs[-1][1] == i - 1:
            runs[-1][1] = i
        else:
            runs.append([i, i])
    parts: list[str] = []
    for a, b in runs:
        parts += [f"{LONG_DAYS[a]} to {LONG_DAYS[b]}"] if b - a > 1 else [LONG_DAYS[i] for i in range(a, b + 1)]
    return " and ".join([", ".join(parts[:-1]), parts[-1]] if len(parts) > 1 else parts)


# ---------------------------------------------------------------- their orders, in words

def order_line(v: dict, full: bool = True) -> str:
    """"Your Business Website (DW-2026-0042) is at step 3 of 5, the build. Amina updated it 2 hours ago and expects to
    finish on 14 January." """
    head = f"Your {v['name']} ({v['number']})" if v["mine"] else f"Order {v['number']}"
    if v["status"] == "Cancelled":
        return f"{head} was cancelled."
    if v["step"] >= 5:
        at = v["at"][4]
        return f"{head} was delivered" + (f" on {_day(local(at))}." if at else ".")
    out = f"{head} is at step {v['step'] + 1} of 5, {AT_STEP[v['step']]}"
    due = f"on {_day(v['due'])}" if v["due"] else ""
    if not full:
        return out + (f", and due {due}." if due else ".")
    ago = _ago(v["updated"])
    who = v["updated_by"].split(" ")[0] if v["updated_by"] else ""
    if who:
        return f"{out}. {who} updated it {ago}" + (f" and expects to finish {due}." if due else ".")
    return f"{out}. It was last updated {ago}" + (f", and we expect to finish {due}." if due else ".")


def track(user: dict, question: str = "") -> dict:
    """"Track my order": how their orders are doing, or the one whose number they typed."""
    m = re.search(r"\bDW[- ]?(\d{4})[- ]?(\d{4})\b", question, re.I)
    if m:
        number = f"DW-{m.group(1)}-{m.group(2)}"
        v = app_orders.find(user, number)
        if not v:
            return {"text": f"I can't find an order with the number {number}. Check your confirmation message, or ask for a person and we will look together."}
        return {"text": order_line(v), "link": ORDERS if v["mine"] else None}
    all_of_them = app_orders.mine(user)["orders"]
    active = [v for v in all_of_them if v["step"] < 5 and v["status"] != "Cancelled"]
    if len(active) == 1:
        return {"text": order_line(active[0])}
    if active:
        some = " ".join(order_line(v, full=False) for v in active[:3])
        return {"text": f"You have {len(active)} orders on the go. {some}", "link": ORDERS}
    done = next((v for v in all_of_them if v["step"] >= 5), None)
    if done:
        return {"text": order_line(done) + " Nothing else is on the go right now.", "link": ORDERS}
    return {"text": "You have no orders yet. Want to start one? It takes four short steps, or just tell me on a call.", "link": START}


def _about(user: dict) -> str:
    """What Fin knows about this customer, for the model."""
    out = [f"Their first name: {app_users.first_name(user) or 'not given'}."]
    rows = app_orders.mine(user)["orders"][:6]
    for v in rows:
        due = f", due {_day(v['due'])}" if v["due"] else ""
        note = f' Latest note from {v["note"]["by"]}: "{v["note"]["text"][:300]}"' if v["note"] else ""
        paid = ["nothing paid yet", "half paid", "paid in full"][v["paid_state"]]
        out.append(f"Order {v['number']}: {v['name']}, status {v['status']}{due}, total {orders.money(None if v['quote'] and not v['total'] else v['total'])}"
                   f"{' plus a quote' if v['quote'] and v['total'] else ''}, {paid}, looked after by {v['coordinator']}.{note}")
    return "\n".join(out if rows else out + ["They have no orders yet."])


# ---------------------------------------------------------------- the chat

def _session(user: dict) -> str:
    with db.tx() as c:
        c.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (f"app-chat:{user['id']}",))
        row = c.execute("SELECT id FROM chat_sessions WHERE user_id = %s ORDER BY created_at LIMIT 1", (user["id"],)).fetchone()
        if not row:
            row = c.execute("INSERT INTO chat_sessions (id, page, user_id) VALUES (gen_random_uuid(), 'The app', %s) RETURNING id", (user["id"],)).fetchone()
    return str(row["id"])


def _add(c, sid: str, role: str, text: str, source: str | None = None, extra: dict | None = None) -> dict:
    return c.execute("INSERT INTO chat_messages (session_id, role, content, source, extra) VALUES (%s, %s, %s, %s, %s) RETURNING *",
                     (sid, role, text, source, db.jsonb(extra) if extra else None)).fetchone()


def _view(m: dict) -> dict:
    x = m["extra"] or {}
    return {"id": m["id"], "who": "you" if m["role"] == "user" else "team" if x.get("by") else "fin", "by": x.get("by"),
            "text": m["content"], "at": m["created_at"], "card": x.get("card"), "link": x.get("link")}


def history(user: dict, before: int | None = None) -> dict:
    """The newest part of the chat, oldest first; `before` a message's id for the part above it."""
    rows = db.all_rows("""SELECT m.* FROM chat_messages m JOIN chat_sessions s ON s.id = m.session_id
                          WHERE s.user_id = %s AND (%s::bigint IS NULL OR m.id < %s) ORDER BY m.id DESC LIMIT %s""",
                       (user["id"], before, before, PAGE + 1))
    first = app_users.first_name(user)
    return {"messages": [_view(m) for m in reversed(rows[:PAGE])], "more": len(rows) > PAGE, "chips": CHIPS,
            "greeting": f"Hi{' ' + first if first else ''}. Ask me about prices, timelines or your orders. You can also tap Call to talk instead."}


def _for_model(sid: str, limit: int = 14) -> list[dict]:
    """The chat so far as the model needs it: starting with the customer, taking turns."""
    rows = db.all_rows("SELECT role, content, extra FROM (SELECT * FROM chat_messages WHERE session_id = %s ORDER BY id DESC LIMIT %s) x ORDER BY id",
                       (sid, limit))
    out: list[dict] = []
    for r in rows:
        by = (r["extra"] or {}).get("by")
        text = f"({by}, a person from the team, wrote this) {r['content']}" if by else r["content"]
        if out and out[-1]["role"] == r["role"]:
            out[-1]["content"] += "\n" + text
        elif out or r["role"] == "user":
            out.append({"role": r["role"], "content": text})
    if out and out[-1]["role"] == "user":
        out.pop()
    return out


def _to_team(c, user: dict, sid: str, question: str, asked: bool) -> None:
    """Put the chat in front of the team: one open inbox message for each customer, with the last lines of the chat."""
    name = user["name"] or user["email"]
    lines = c.execute("SELECT role, content, extra FROM (SELECT * FROM chat_messages WHERE session_id = %s ORDER BY id DESC LIMIT 7) x ORDER BY id",
                      (sid,)).fetchall()[:-1]   # the last one is the question itself
    said = "\n".join(f"{(user['name'] or 'Customer') if r['role'] == 'user' else (r['extra'] or {}).get('by') or 'Fin'}: {r['content']}" for r in lines)
    body = question if not asked else f"Asked for a person: {question}" if question.lower() != CHIPS[1].lower() else "Asked for a person."
    old = c.execute("SELECT id, body FROM inbox_messages WHERE status = 'open' AND data->>'app_chat' = %s ORDER BY id DESC LIMIT 1 FOR UPDATE",
                    (str(user["id"]),)).fetchone()
    if old:   # still waiting for an answer: the same message, with the new words
        c.execute("""UPDATE inbox_messages SET body = %s, created_at = now(), data = data - 'read' WHERE id = %s""",
                  ((old["body"] + "\n" + body)[-4000:], old["id"]))
        return
    me, first = settings_store.owner_first_name(c), app_users.first_name(user)
    hi = f"Hi {first}," if first else "Hi,"
    replies = [f"{hi} thanks for asking. I'm looking into it and will answer here today. {me}",
               f"{hi} happy to help. Could you tell me a little more? {me}",
               f"{hi} shall I call you about this? Book a time in the app that suits you. {me}"]
    ini = "".join(w[0] for w in name.split()[:2]).upper() or "?"
    order = c.execute("""SELECT number FROM orders WHERE user_id = %s AND status NOT IN ('Delivered', 'Cancelled') ORDER BY updated_at DESC LIMIT 1""",
                      (user["id"],)).fetchone()
    facts = [["About", "Wants a person" if asked else "A question Fin could not answer"], ["Came from", "Chat in the app"]]
    c.execute("""INSERT INTO inbox_messages (kind, name, phone, email, contact, body, facts, replies, data, order_number)
                 VALUES ('Message', %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
              (name, user["phone"] or None, user["email"], user["email"], body + (f"\n\nEarlier in the chat:\n{said}" if said else ""),
               db.jsonb(facts), db.jsonb(replies), db.jsonb({"ini": ini, "app_chat": str(user["id"]), "app_user": user["id"]}),
               order["number"] if order else None))
    mail.message_email(c, name, user["email"], "a question in the app's chat", question, user_id=user["id"])


def team_reply(c, user_id: int, text: str, by: str) -> bool:
    """A person's answer from the dashboard's inbox: it appears in the customer's chat, and their phone tells them.
    False when the account is gone."""
    if not c.execute("SELECT 1 AS x FROM app_users WHERE id = %s", (user_id,)).fetchone():
        return False
    row = c.execute("SELECT id FROM chat_sessions WHERE user_id = %s ORDER BY created_at LIMIT 1", (user_id,)).fetchone()
    if not row:
        row = c.execute("INSERT INTO chat_sessions (id, page, user_id) VALUES (gen_random_uuid(), 'The app', %s) RETURNING id", (user_id,)).fetchone()
    _add(c, str(row["id"]), "assistant", text.strip(), "team", {"by": by})
    push.queue(c, user_id, "message", f"{by.split(' ')[0]} from DeepWork", text.strip(), "/chat")
    return True


def _card(code: str, services: list[dict]) -> dict | None:
    s = next((x for x in services if x["code"] == code), None)
    return {"code": code, "price": s["price_label"], "days": s["days"]} if s else None


def _code_of(answer: dict) -> str | None:
    """The price list code of the service whose card is in an answer."""
    name = (answer.get("card") or {}).get("name")
    return next((k for k, v in assistant.CARDS.items() if v["name"] == name), None) if name else None


def _fixed(user: dict, q: str) -> dict | None:
    """The buttons above the keyboard, and the same words typed by hand."""
    t = q.lower().strip(" .!?")
    if t == "track my order" or re.fullmatch(r"dw[- ]?\d{4}[- ]?\d{4}", t):
        return track(user, q)
    if t == "talk to a person":
        return {"person": True}
    if t == "book a call back":
        return {"text": "Happy to. Pick a time that suits you and a person will call you, inside the app or on your phone.", "link": BOOK}
    if t == "start a project":
        return {"text": "Great. It takes four short steps, or just tell me on a call and I will fill them in.", "link": START}
    if t == "do you work weekends":
        days = open_days()
        return {"text": f"The team works {days}. I answer calls and messages every day, at any hour." if days else
                "The team is away right now. I answer calls and messages every day, at any hour."}
    return None


def _rules(user: dict, q: str) -> dict:
    """Without a language model: the website's rule-based answers, in the app's words."""
    if assistant.ASKS_NUMBER.search(q.lower()):
        phone = settings_store.public_phone()
        return {"text": f"Our phone number is {phone}. You can also tap Call to talk to me here, at any hour." if phone else
                "We don't have a number to dial. Tap Call to talk to me here in the app, at any hour."}
    a = assistant.rules_or_kb(q)
    if a.get("person"):
        return {"person": True}
    if a.get("tab") == 1:
        return _fixed(user, "Book a call back")
    if a.get("tab") == 2:
        return track(user, q)
    if a.get("start"):
        return _fixed(user, "Start a project")
    if a.get("unknown"):
        return {"unknown": True}
    if a.get("src") == "Company profile" and a["text"].startswith("We're open"):
        return _fixed(user, "Do you work weekends?")
    return {"text": a["text"], "code": _code_of(a), "src": a.get("src")}


async def reply(user: dict, text: str) -> dict:
    """Save what they typed, answer it, and return both messages."""
    q, t0 = text.strip()[:1000], time.monotonic()
    sid = await run_in_threadpool(_session, user)
    a = await run_in_threadpool(_fixed, user, q)
    source = "rules"
    if a is None and get_settings().ai_enabled:
        hist = await run_in_threadpool(_for_model, sid)
        out = await assistant._model(hist, q, await run_in_threadpool(_about, user))
        if out is not None:
            source = "model"
            before = next((m["content"] for m in reversed(hist) if m["role"] == "user"), "")
            out = await run_in_threadpool(assistant.gate, out, q, before.split("\n")[-1])
            link = BOOK if out.get("tab") == 1 else ORDERS if out.get("tab") == 2 else START if out.get("start") else None
            a = ({"person": True} if out.get("person") else {"unknown": True} if out.get("unknown") else
                 {"text": out["text"], "link": link, "code": _code_of(out), "src": out.get("src")}) | {"lang": out.get("lang", "english"), "asked": out.get("asked", "")}
    if a is None:
        a = await run_in_threadpool(_rules, user, q)
    return await run_in_threadpool(_save, user, sid, q, a, source, assistant.how(a, bool(a.get("unknown")), t0))


def _save(user: dict, sid: str, q: str, a: dict, source: str, how: dict) -> dict:
    me, lang = settings_store.owner_first_name(), assistant.written_in(q, a.get("lang", ""))
    if a.get("person"):
        a["text"] = assistant.SAY[lang]["passed"].format(me=me)
    elif a.get("unknown"):
        a["text"] = assistant.SAY[lang]["asking"].format(me=me)
        knowledge.record_gap(*assistant.gap(q, lang, a.get("asked", ""), "Asked in the app"))
    extra = {k: v for k, v in (("card", _card(a["code"], assistant.catalogue()) if a.get("code") else None), ("link", a.get("link"))) if v} | how
    with db.tx() as c:
        mine = _add(c, sid, "user", q, source)
        if a.get("person") or a.get("unknown"):
            _to_team(c, user, sid, q, bool(a.get("person")))
        fin = _add(c, sid, "assistant", a["text"], source, extra)
    return {"messages": [_view(mine), _view(fin)], "passed_on": bool(a.get("person") or a.get("unknown"))}
