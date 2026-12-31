"""Everything the team changes from the dashboard: orders, escalations, inbox, knowledge, catalogue, agent, website,
settings, emails and calls. Every endpoint needs a signed-in user; business settings need the owner, and a Viewer
can only look (see deps.no_viewers)."""
import re
from datetime import timedelta
from typing import Literal

from anyio import from_thread
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, EmailStr, Field, field_validator

from .. import db
from ..config import get_settings
from ..deps import current_user, no_viewers, owner_only
from ..security import make_invite_token
from ..services import agent_setup, app_chat, app_live, app_orders, assistant, docs_import, knowledge, orders, phone, push, settings_store
from ..services import email as mail
from ..timefmt import hhmm, now

router = APIRouter(prefix="/api", tags=["dashboard actions"], dependencies=[Depends(no_viewers)])


def num_id(value: str | int, prefix: str = "") -> int:
    """The screens show ids like "m7" or "e14"; accept those and plain numbers."""
    v = str(value).strip()
    if prefix and v.startswith(prefix):
        v = v[len(prefix):]
    if not v.isdigit():
        raise HTTPException(404, "Not found.")
    return int(v)

ICON_PHONE = ("M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 "
              "2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7")
ICON_CHECK = "M20 6 9 17l-5-5"
ICON_UNDO = "M3 7v6h6M21 17a9 9 0 0 0-15-6.7L3 13"


def _404(what: str):
    raise HTTPException(404, f"{what} not found. It may have been removed.")


# ---------------------------------------------------------------- orders

class OrderPatch(BaseModel):
    status: str | None = None
    reason: str | None = Field(default=None, max_length=500)   # why it was cancelled
    paid: int | None = Field(default=None, ge=0, le=2)          # 0 not paid, 1 deposit, 2 in full
    note: str | None = Field(default=None, max_length=1000)     # shown on the customer's tracking page


def _event(c, order_id: int, text: str, actor: str, kind: str = "note") -> None:
    c.execute("INSERT INTO order_events (order_id, kind, text, actor) VALUES (%s, %s, %s, %s)", (order_id, kind, text, actor))


def _move(c, number: str, to: str, actor: str) -> dict | None:
    """Move an order and tell the customer when it reaches a step they care about."""
    before = c.execute("SELECT status FROM orders WHERE number = %s", (number,)).fetchone()
    if not before:
        return None
    o = orders.move(c, number, to, actor)
    if orders.STAGE[to] > orders.STAGE[before["status"]]:   # a step back (a card dropped by mistake) is not news
        mail.status_email(c, o)
        app_orders.notify(c, o, app_orders.NEWS[to])
    return o


def _tell_customers(tasks: BackgroundTasks) -> None:
    """Send the emails and phone notifications this change has written, once it is saved."""
    tasks.add_task(mail.send_pending)
    tasks.add_task(push.send_pending)


@router.patch("/orders/{number}")
def update_order(number: str, body: OrderPatch, tasks: BackgroundTasks, user: dict = Depends(current_user)):
    number = number.strip().upper()
    if body.status and body.status not in orders.STATUSES:
        raise HTTPException(422, "Unknown status.")
    if body.status == "Cancelled" and not (body.reason or "").strip():
        raise HTTPException(422, "Say why you are cancelling. The customer may ask.")
    with db.tx() as c:
        o = c.execute("SELECT * FROM orders WHERE number = %s", (number,)).fetchone()
        if not o:
            _404("Order")
        if body.status and body.status != o["status"]:
            o = _move(c, number, body.status, user["name"])
            if body.status == "Cancelled":
                _event(c, o["id"], "Cancelled: " + body.reason.strip(), user["name"], "cancelled")
        if body.paid is not None and body.paid != o["paid_state"]:
            was = o["paid_state"]
            o = c.execute("UPDATE orders SET paid_state = %s, updated_at = now() WHERE id = %s RETURNING *", (body.paid, o["id"])).fetchone()
            _event(c, o["id"], orders.PAID[body.paid], user["name"], "payment")
            mail.receipt_email(c, o, was)
            if orders.PAID[body.paid] in app_orders.PAID_NEWS:
                app_orders.notify(c, o, app_orders.PAID_NEWS[orders.PAID[body.paid]])
        if body.note and body.note.strip():
            _event(c, o["id"], body.note.strip(), user["name"])
            app_orders.notify(c, o, f"{user['name'].split(' ')[0]}: {body.note.strip()}")
    _tell_customers(tasks)
    return {"ok": True, "status": o["status"]}


class BulkMove(BaseModel):
    numbers: list[str] = Field(min_length=1, max_length=200)
    status: str


@router.post("/orders/bulk")
def bulk_move(body: BulkMove, tasks: BackgroundTasks, user: dict = Depends(current_user)):
    if body.status not in orders.STATUSES or body.status == "Cancelled":
        raise HTTPException(422, "Pick a stage to move the orders to.")
    moved = 0
    with db.tx() as c:
        for n in body.numbers:
            if _move(c, n.strip().upper(), body.status, user["name"]):
                moved += 1
    _tell_customers(tasks)
    return {"moved": moved}


class ItemIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    price: float | None = Field(default=None, ge=0, le=1_000_000)  # dollars; empty means a quote


class OrderIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr | None = None

    @field_validator("email", mode="before")
    @classmethod
    def _blank(cls, v):
        return None if isinstance(v, str) and not v.strip() else v
    phone: str = Field(default="", max_length=40)
    source: Literal["Phone", "Website", "Email", "App"] = "Email"
    items: list[ItemIn] = Field(min_length=1, max_length=30)


@router.post("/orders")
def create_order(body: OrderIn, tasks: BackgroundTasks, user: dict = Depends(current_user)):
    """An order typed in by hand, for walk-ins and email requests."""
    items = [(i.name.strip(), round(i.price * 100) if i.price is not None else None) for i in body.items]
    with db.tx() as c:
        o = orders.create_order(c, name=body.name.strip(), source=body.source, items=items, email=str(body.email) if body.email else None,
                                phone=body.phone.strip() or None, actor=user["name"])
        mail.order_emails(c, o, orders.items_for(c, [o["id"]])[o["id"]])
    tasks.add_task(mail.send_pending)
    return {"number": o["number"], "status": o["status"]}


# ---------------------------------------------------------------- escalations

RESOLUTIONS = ("Called back", "Solved on the call", "Callback booked", "No action needed")


def _timeline(c, esc_id: int, row: list) -> None:
    c.execute("""UPDATE escalations SET data = jsonb_set(CASE WHEN jsonb_typeof(data) = 'object' THEN data ELSE '{}'::jsonb END,
                 '{timeline}', coalesce(data->'timeline', '[]'::jsonb) || %s) WHERE id = %s""", (db.jsonb([row]), esc_id))


def _ring_and_connect(customer_phone: str, name: str) -> bool:
    """Ring the owner's phone, then connect them to the customer."""
    s = get_settings()
    if not (s.phone_alerts_enabled and customer_phone and len(re.sub(r"\D", "", customer_phone)) >= 8):
        return False
    from html import escape
    twiml = (f'<Response><Say language="{escape(s.voice_language)}">Connecting you to {escape(name)}.</Say>'
             f'<Dial callerId="{escape(s.twilio_phone_number)}">{escape(re.sub(r"[^0-9+]", "", customer_phone))}</Dial></Response>')
    return phone.place_call(s.owner_phone, twiml) is not None


def _ring_in_app(app_user: int, user: dict, reason: tuple[str, str]) -> dict | None:
    """Call a customer in the phone app: their phone rings, and the browser this came from joins the call with a ticket
    (routers/app_call.py). "on": they are talking to Fin right now, so there is nothing to ring. "rings": their phone can
    show the call when the app is closed. None when the account is gone."""
    who = db.one_row("SELECT * FROM app_users WHERE id = %s", (app_user,))
    if not who:
        return None
    with db.tx() as c:
        rings = push.reachable(c, app_user)
    return from_thread.run(app_live.reach, who, user["name"], reason) | {"rings": rings}


@router.post("/escalations/{ref}/take")
def take_escalation(ref: str, call: bool = True, user: dict = Depends(current_user)):
    with db.tx() as c:
        e = c.execute("SELECT * FROM escalations WHERE ref = %s FOR UPDATE", (ref,)).fetchone()
        if not e:
            _404("Escalation")
        if e["status"] == "resolved":
            raise HTTPException(409, "This one is already resolved.")
        if e["status"] != "taken":
            c.execute("UPDATE escalations SET status = 'taken' WHERE id = %s", (e["id"],))
            _timeline(c, e["id"], [f"Taken by {user['name']}", "Calling the customer back", hhmm(now()), ICON_PHONE])
    app_id = (e["data"] or {}).get("app_user")
    app = _ring_in_app(app_id, user, ("escalation", ref)) if call and app_id else None
    ringing = _ring_and_connect(e["phone"], e["customer_name"]) if call and not app else False
    return {"ok": True, "ringing": ringing, "app": app}


@router.post("/escalations/{ref}/release")
def release_escalation(ref: str, user: dict = Depends(current_user)):
    with db.tx() as c:
        e = c.execute("SELECT id, status FROM escalations WHERE ref = %s FOR UPDATE", (ref,)).fetchone()
        if not e:
            _404("Escalation")
        if e["status"] == "taken":
            c.execute("UPDATE escalations SET status = 'open' WHERE id = %s", (e["id"],))
            _timeline(c, e["id"], [f"Released by {user['name']}", "Back in the queue", hhmm(now()), ICON_UNDO])
    return {"ok": True}


class ResolveIn(BaseModel):
    resolution: Literal["Called back", "Solved on the call", "Callback booked", "No action needed"]
    note: str = Field(default="", max_length=1000)


@router.post("/escalations/{ref}/resolve")
def resolve_escalation(ref: str, body: ResolveIn, user: dict = Depends(current_user)):
    with db.tx() as c:
        e = c.execute("SELECT * FROM escalations WHERE ref = %s FOR UPDATE", (ref,)).fetchone()
        if not e:
            _404("Escalation")
        note = body.note.strip()
        c.execute("""UPDATE escalations SET status = 'resolved', resolved_at = now(), resolved_by = %s, resolution = %s WHERE id = %s""",
                  (user["name"], body.resolution + (f": {note}" if note else ""), e["id"]))
        _timeline(c, e["id"], [f"Resolved: {body.resolution.lower()}", note or f"By {user['name']}", hhmm(now()), ICON_CHECK])
    return {"ok": True}


@router.post("/escalations/{ref}/remind")
def remind_escalation(ref: str, user: dict = Depends(current_user)):
    """Bring an open escalation back into the notifications in an hour."""
    at = now() + timedelta(hours=1)
    if not db.run("UPDATE escalations SET data = data || %s WHERE ref = %s AND status IN ('open', 'taken')",
                  (db.jsonb({"remind_at": at.isoformat()}), ref)):
        raise HTTPException(409, "This one is already resolved.")
    return {"ok": True, "at": hhmm(at)}


@router.post("/escalations/{ref}/reopen")
def reopen_escalation(ref: str, user: dict = Depends(current_user)):
    n = db.run("UPDATE escalations SET status = 'open', resolved_at = NULL, resolved_by = NULL, resolution = NULL WHERE ref = %s", (ref,))
    if not n:
        _404("Escalation")
    return {"ok": True}


# ---------------------------------------------------------------- inbox

def _inbox_row(c, mid: str | int) -> dict:
    m = c.execute("SELECT * FROM inbox_messages WHERE id = %s FOR UPDATE", (num_id(mid, "m"),)).fetchone()
    if not m:
        _404("Message")
    return m


def _mark_done(c, m: dict, how: str, user: dict, extra: dict | None = None) -> None:
    c.execute("UPDATE inbox_messages SET status = 'done', handled_at = now(), handled_by = %s, data = data || %s WHERE id = %s",
              (user["name"], db.jsonb({"how": how, **(extra or {})}), m["id"]))
    if m["kind"] == "Call back":
        c.execute("UPDATE callbacks SET status = 'done' WHERE inbox_id = %s AND status = 'booked'", (m["id"],))


class ReplyIn(BaseModel):
    text: str = Field(min_length=1, max_length=5000)


@router.post("/inbox/{mid}/reply")
def inbox_reply(mid: str, body: ReplyIn, tasks: BackgroundTasks, user: dict = Depends(current_user)):
    s = get_settings()
    with db.tx() as c:
        m = _inbox_row(c, mid)
        app_id = (m["data"] or {}).get("app_user")
        if app_id and app_chat.team_reply(c, app_id, body.text, user["name"]):
            via = "app"
            if m["email"] and not push.reachable(c, app_id):   # their phone can't tell them, so an email does
                mail.reply_email(c, m["email"], m["name"], body.text, user["name"], app_id)
        elif m["email"]:
            via = "email"
            mail.reply_email(c, m["email"], m["name"], body.text, user["name"])
        elif m["phone"] and s.voice_enabled and s.twilio_phone_number:
            via = "text"
        else:
            raise HTTPException(409, "There is no email for this person and texts are not set up yet. Call them, then mark it done.")
        _mark_done(c, m, "Replied", user, {"reply": body.text.strip(), "via": via})
    if via == "text" and not phone.send_sms(m["phone"], body.text.strip()):
        db.run("UPDATE inbox_messages SET status = 'open', handled_at = NULL, handled_by = NULL WHERE id = %s", (num_id(mid, "m"),))
        raise HTTPException(502, "The text could not be sent. Check the phone number and the Twilio settings.")
    _tell_customers(tasks)
    return {"ok": True, "via": via}


class DoneIn(BaseModel):
    how: str = Field(default="Handled", max_length=40)


@router.post("/inbox/{mid}/done")
def inbox_done(mid: str, body: DoneIn, user: dict = Depends(current_user)):
    with db.tx() as c:
        _mark_done(c, _inbox_row(c, mid), body.how.strip() or "Handled", user)
    return {"ok": True}


@router.post("/inbox/{mid}/reopen")
def inbox_reopen(mid: str, user: dict = Depends(current_user)):
    with db.tx() as c:
        m = _inbox_row(c, mid)
        c.execute("UPDATE inbox_messages SET status = 'open', handled_at = NULL, handled_by = NULL WHERE id = %s", (num_id(mid, "m"),))
        if m["kind"] == "Call back":
            c.execute("UPDATE callbacks SET status = 'booked' WHERE inbox_id = %s AND status = 'done'", (num_id(mid, "m"),))
    return {"ok": True}


@router.post("/inbox/{mid}/read")
def inbox_read(mid: str, user: dict = Depends(current_user)):
    """Someone on the team has opened the message: it no longer shows as new."""
    db.run("""UPDATE inbox_messages SET data = data || '{"read": true}'::jsonb WHERE id = %s""", (num_id(mid, "m"),))
    return {"ok": True}


@router.get("/inbox/{mid}/voicemail")
def inbox_voicemail(mid: str, user: dict = Depends(current_user)):
    """The voicemail a caller left, for the player in the inbox."""
    m = db.one_row("SELECT data FROM inbox_messages WHERE id = %s", (num_id(mid, "m"),))
    if not m:
        _404("Message")
    url = ((m["data"] or {}).get("recording") or "").removesuffix(".mp3")
    if not url:
        raise HTTPException(404, "There is no voicemail recording for this message.")
    audio = phone.fetch_recording(url)
    if audio is None:
        raise HTTPException(502, "The voicemail could not be loaded from the phone provider. Try again.")
    return Response(content=audio, media_type="audio/mpeg", headers={"Cache-Control": "private, no-store"})


@router.post("/inbox/{mid}/call")
def inbox_call(mid: str, user: dict = Depends(current_user)):
    """Call the person who asked for a call back: in the app when that is where they want it (or wrote from), otherwise by
    ringing the signed-in owner's phone and connecting them."""
    m = db.one_row("SELECT id, name, phone, data FROM inbox_messages WHERE id = %s", (num_id(mid, "m"),))
    if not m:
        _404("Message")
    d = m["data"] or {}
    if d.get("app_user") and d.get("way") != "phone":
        app = _ring_in_app(d["app_user"], user, ("inbox", str(m["id"])))
        if app:
            return {"ringing": False, "phone": m["phone"] or "", "app": app}
    return {"ringing": _ring_and_connect(m["phone"] or "", m["name"]), "phone": m["phone"] or "", "app": None}


# ---------------------------------------------------------------- knowledge

class DocIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    kind: Literal["Policy", "FAQ", "Company", "Other"] = "Other"
    body: str = Field(min_length=20, max_length=200_000)


def _add_doc(title: str, kind: str, body: str, user: dict) -> dict:
    """The owner's documents go live at once; anyone else's wait for the owner's approval."""
    status = "Live" if user["role"] == "Owner" else "Needs approval"
    return db.one_row("""INSERT INTO knowledge_docs (title, kind, status, body, chunks, updated_by)
                         VALUES (%s, %s, %s, %s, %s, %s) RETURNING id, title, kind, status, chunks""",
                      (title, kind, status, body, knowledge.chunk_count(body), user["name"]))


@router.post("/knowledge/docs")
def add_doc(body: DocIn, user: dict = Depends(current_user)):
    return _add_doc(body.title.strip(), body.kind, body.body.strip(), user)


@router.post("/knowledge/upload")
def upload_doc(file: UploadFile = File(...), kind: str = Form(default="auto"), user: dict = Depends(current_user)):
    data = file.file.read(docs_import.MAX_BYTES + 1)
    try:
        text = docs_import.to_text(file.filename or "", data)
    except docs_import.ImportError_ as e:
        raise HTTPException(422, str(e))
    if kind not in ("Policy", "FAQ", "Company", "Other"):
        name = (file.filename or "").lower()
        kind = ("Policy" if re.search(r"polic|terms|refund|payment|contract", name) else "FAQ" if "faq" in name
                else "Company" if re.search(r"company|about|profile|team", name) else "Other")
    return _add_doc(docs_import.title_from(file.filename or ""), kind, text, user)


@router.post("/knowledge/docs/{doc_id}/approve")
def approve_doc(doc_id: int, user: dict = Depends(owner_only)):
    d = db.one_row("SELECT body FROM knowledge_docs WHERE id = %s", (doc_id,))
    if not d:
        _404("Document")
    db.run("UPDATE knowledge_docs SET status = 'Live', chunks = %s, updated_at = now(), updated_by = %s WHERE id = %s",
           (knowledge.chunk_count(d["body"]), user["name"], doc_id))
    return {"ok": True}


@router.post("/knowledge/docs/{doc_id}/reject")
def reject_doc(doc_id: int, user: dict = Depends(owner_only)):
    if not db.run("UPDATE knowledge_docs SET status = 'Rejected', updated_at = now(), updated_by = %s WHERE id = %s", (user["name"], doc_id)):
        _404("Document")
    return {"ok": True}


class DocPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    kind: Literal["Policy", "FAQ", "Company", "Other"] | None = None
    body: str | None = Field(default=None, min_length=20, max_length=200_000)
    status: Literal["Live", "Archived"] | None = None


@router.patch("/knowledge/docs/{doc_id}")
def update_doc(doc_id: int, body: DocPatch, user: dict = Depends(owner_only)):
    with db.tx() as c:
        d = c.execute("SELECT * FROM knowledge_docs WHERE id = %s FOR UPDATE", (doc_id,)).fetchone()
        if not d:
            _404("Document")
        text = body.body.strip() if body.body else d["body"]
        c.execute("""UPDATE knowledge_docs SET title = %s, kind = %s, body = %s, chunks = %s, status = %s, updated_at = now(), updated_by = %s
                     WHERE id = %s""", (body.title.strip() if body.title else d["title"], body.kind or d["kind"], text,
                                        knowledge.chunk_count(text), body.status or d["status"], user["name"], doc_id))
    return {"ok": True}


TEAM_DOC = "Answers from the team"


class AnswerIn(BaseModel):
    answer: str = Field(min_length=5, max_length=2000)


@router.post("/knowledge/gaps/{gid}/answer")
def answer_gap(gid: int, body: AnswerIn, user: dict = Depends(owner_only)):
    """Save the team's answer to a question Fin could not answer. Fin uses it from the next question on."""
    with db.tx() as c:
        g = c.execute("SELECT * FROM knowledge_gaps WHERE id = %s FOR UPDATE", (gid,)).fetchone()
        if not g:
            _404("Question")
        q = g["question"].strip().rstrip("?") + "?"
        line = f"{q} {' '.join(body.answer.split())}"  # one line, so the question and its answer stay together
        doc = c.execute("SELECT id, body FROM knowledge_docs WHERE title = %s AND status = 'Live' ORDER BY id LIMIT 1", (TEAM_DOC,)).fetchone()
        if doc:
            text = doc["body"].rstrip() + "\n" + line
            c.execute("UPDATE knowledge_docs SET body = %s, chunks = %s, updated_at = now(), updated_by = %s WHERE id = %s",
                      (text, knowledge.chunk_count(text), user["name"], doc["id"]))
        else:
            c.execute("""INSERT INTO knowledge_docs (title, kind, status, body, chunks, updated_by) VALUES (%s, 'FAQ', 'Live', %s, 1, %s)""",
                      (TEAM_DOC, line, user["name"]))
        c.execute("UPDATE knowledge_gaps SET status = 'answered', suggestion = %s, answered_at = now() WHERE id = %s", (body.answer.strip(), gid))
    return {"ok": True}


@router.post("/knowledge/gaps/{gid}/dismiss")
def dismiss_gap(gid: int, user: dict = Depends(current_user)):
    if not db.run("UPDATE knowledge_gaps SET status = 'dismissed' WHERE id = %s", (gid,)):
        _404("Question")
    return {"ok": True}


class TestIn(BaseModel):
    question: str = Field(min_length=2, max_length=500)


@router.post("/knowledge/test")
async def test_question(body: TestIn, user: dict = Depends(current_user)):
    """Show which pieces of the knowledge base match a question, and what Fin would answer."""
    import asyncio
    ans = await assistant.preview(body.question)
    hits = await asyncio.to_thread(knowledge.search, body.question, 3)
    if ans.get("asked"):     # asked in Urdu: the passages are found with the question in English
        english = await asyncio.to_thread(knowledge.search, ans["asked"], 3)
        hits = english if english and (not hits or english[0][1] >= hits[0][1]) else hits
    # kb: the answer leans on the knowledge base, so the hand-over threshold applies to it
    return {"hits": hits, "answer": ans["text"], "source": ans.get("src", ""), "by": ans["by"],
            "kb": ans["kb"], "unknown": ans["unknown"], "threshold": knowledge.threshold(),
            "asked": ans.get("asked", ""), "handover": assistant.SAY[ans.get("lang", "english")]["handover"]}


class ThresholdIn(BaseModel):
    value: float = Field(ge=0.2, le=0.6)


@router.put("/knowledge/threshold")
def set_threshold(body: ThresholdIn, user: dict = Depends(owner_only)):
    with db.tx() as c:
        cur = settings_store.get("knowledge", c)
        settings_store.put("knowledge", dict(cur, threshold=round(body.value, 2)), user["name"], c)
    return {"ok": True, "threshold": round(body.value, 2)}


# ---------------------------------------------------------------- catalogue

class ServicePatch(BaseModel):
    price: str | None = Field(default=None, max_length=40)       # "$1,200", "1200", "$40 /min" or "Quote"
    availability: Literal["available", "limited", "paused"] | None = None
    days: int | None = Field(default=None, ge=1, le=365)


def parse_price(value: str, old_label: str) -> tuple[int | None, str]:
    v = value.strip()
    if v.lower() in ("quote", "custom", "on quote"):
        return None, "Quote"
    m = re.fullmatch(r"\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:/\s*([a-z ]+))?", v, re.I)
    if not m:
        raise HTTPException(422, "Enter a price like $450, $40 / minute or Quote.")
    amount = float(m.group(1).replace(",", ""))
    unit = (m.group(2) or (old_label.split("/", 1)[1] if "/" in old_label else "")).strip()
    label = "$" + (f"{amount:,.0f}" if amount == int(amount) else f"{amount:,.2f}") + (f" / {unit}" if unit else "")
    return round(amount * 100), label


def log_catalogue(c, lines: list[str], by: str) -> None:
    cat = settings_store.get("catalogue", c) or {}
    stamp = now().isoformat()
    cat["log"] = ([[t, stamp, by] for t in lines] + cat.get("log", []))[:20]
    settings_store.put("catalogue", cat, by, c)


@router.patch("/catalogue/{code}")
def update_service(code: str, body: ServicePatch, user: dict = Depends(owner_only)):
    changes = []
    with db.tx() as c:
        s = c.execute("SELECT * FROM services WHERE code = %s FOR UPDATE", (code,)).fetchone()
        if not s:
            _404("Service")
        if body.price is not None:
            cents, label = parse_price(body.price, s["price_label"])
            if label != s["price_label"]:
                c.execute("UPDATE services SET price_cents = %s, price_label = %s, updated_at = now() WHERE id = %s", (cents, label, s["id"]))
                changes.append(f"{s['name']} price: {s['price_label']} to {label}")
        if body.availability and body.availability != s["availability"]:
            c.execute("UPDATE services SET availability = %s, updated_at = now() WHERE id = %s", (body.availability, s["id"]))
            changes.append(f"{s['name']}: {body.availability}")
        if body.days and body.days != s["days"]:
            c.execute("UPDATE services SET days = %s, updated_at = now() WHERE id = %s", (body.days, s["id"]))
            changes.append(f"{s['name']}: {body.days} days")
        if changes:
            log_catalogue(c, changes, user["name"])
    return {"ok": True, "changes": changes}


# ---------------------------------------------------------------- agent (Fin)

class AgentIn(BaseModel):
    rules: dict[str, float] = Field(default_factory=dict)       # rule code -> new value
    voice: Literal["Warm", "Bright", "Calm"] = "Warm"
    greeting: str = Field(min_length=10, max_length=600)
    langs: list[Literal["English", "Urdu", "Sindhi"]] = Field(default_factory=lambda: ["English"], min_length=1, max_length=3)
    traits: list[int] = Field(default_factory=lambda: [2, 1, 1], min_length=3, max_length=3)  # formal..casual, brief..detailed, sells
    speed: int = Field(default=100, ge=80, le=120)              # percent of normal speaking speed
    publish: bool = False

    @field_validator("traits")
    @classmethod
    def _traits(cls, v: list[int]) -> list[int]:
        if any(x < 0 or x > 4 for x in v):
            raise ValueError("Each personality slider goes from 0 to 4.")
        return v


def _agent_changes(old: dict, cfg: dict, rule_changes: list[str]) -> str:
    out = list(rule_changes)
    if old.get("greeting") != cfg["greeting"]:
        out.append("new greeting")
    if old.get("voice", "Warm") != cfg["voice"]:
        out.append(f"{cfg['voice'].lower()} voice")
    if int(old.get("speed") or 100) != cfg["speed"]:
        out.append(f"speed {cfg['speed'] / 100:.2f}x")
    if agent_setup.traits(old) != cfg["traits"]:
        out.append("personality")
    if agent_setup.langs(old) != cfg["langs"]:
        out.append("speaks " + ", ".join(cfg["langs"]))
    text = ", ".join(out) or "Settings saved again"
    return text[:1].upper() + text[1:]


@router.put("/agent")
def save_agent(body: AgentIn, user: dict = Depends(current_user)):
    """Save the Agent screen as a draft, or (owner only) run the 26 test calls and put a new version live if they pass."""
    if body.publish and user["role"] != "Owner":
        raise HTTPException(403, "Only the owner can put a new version live. Save it as a draft instead.")
    a = settings_store.get("agent")
    rules = [dict(r) for r in a.get("rules", [])]
    changed = []
    for r in rules:
        if r["code"] in body.rules and isinstance(r.get("value"), (int, float)) and not isinstance(r.get("value"), bool):
            v = min(r["max"], max(r["min"], body.rules[r["code"]]))
            v = round(v, 2) if isinstance(r["step"], float) and r["step"] < 1 else int(round(v))
            if v != r["value"]:
                show = (lambda x: f"${x:,}") if r["code"] == "E8" else (lambda x: f"{x}")
                changed.append(f"{r['code']} {show(r['value'])} to {show(v)}")
                r["value"] = v
    cfg = {"rules": rules, "voice": body.voice, "greeting": body.greeting.strip(), "langs": list(dict.fromkeys(body.langs)),
           "traits": body.traits, "speed": body.speed}
    if not body.publish:
        a["draft"] = cfg | {"by": user["name"], "at": now().isoformat()}
        settings_store.put("agent", a, user["name"])
        return {"ok": True, "version": a.get("version", 1), "draft": True}
    tests = agent_setup.run_checks(cfg)
    if not all(t[1] for t in tests):
        return {"ok": False, "version": a.get("version", 1), "tests": tests}
    note = _agent_changes(a, cfg, changed)
    a.update(cfg)
    a["version"] = int(a.get("version", 1)) + 1
    a["version_history"] = ([[a["version"], now().isoformat(), user["name"], note]] + a.get("version_history", []))[:20]
    a.pop("draft", None)
    settings_store.put("agent", a, user["name"])
    return {"ok": True, "version": a["version"], "draft": False, "tests": tests}


class PauseIn(BaseModel):
    minutes: int = Field(default=0, ge=0, le=24 * 60)
    until_resumed: bool = False  # the switch in the side menu: paused until someone switches Fin back on


@router.post("/agent/pause")
def pause_agent(body: PauseIn, user: dict = Depends(current_user)):
    """Pause Fin: new calls go to voicemail until the time runs out. 0 minutes resumes now."""
    a = settings_store.get("agent")
    if body.until_resumed:
        a["paused_until"] = "9999-12-31T00:00:00+00:00"
    else:
        a["paused_until"] = (now() + timedelta(minutes=body.minutes)).isoformat() if body.minutes else None
    settings_store.put("agent", a, user["name"])
    return {"paused_until": a["paused_until"]}


# ---------------------------------------------------------------- website texts

class Toggles(BaseModel):
    live: bool
    work: bool
    est: bool
    banner: bool


class WebsiteIn(BaseModel):
    hl: str = Field(min_length=5, max_length=140)
    sub: str = Field(min_length=5, max_length=300)
    phone: str = Field(min_length=6, max_length=30)
    tg: Toggles
    bannerText: str = Field(default="", max_length=200)


@router.put("/website")
def publish_website(body: WebsiteIn, user: dict = Depends(current_user)):
    w = settings_store.get("website")
    new = body.model_dump()
    new = {k: (v.strip() if isinstance(v, str) else v) for k, v in new.items()}
    changes = sum(1 for k in ("hl", "sub", "phone", "bannerText") if new[k] != w.get(k))
    changes += sum(1 for k, v in new["tg"].items() if (w.get("tg") or {}).get(k) != v)
    if not changes:
        return {"changes": 0}
    w.update(new)
    w["history"] = ([[f"{changes} change{'s' if changes > 1 else ''} published", user["name"], now().isoformat()]] + w.get("history", []))[:10]
    settings_store.put("website", w, user["name"])
    return {"changes": changes}


# ---------------------------------------------------------------- business settings and team

HHMM = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


class InviteIn(BaseModel):
    email: EmailStr
    role: Literal["Staff", "Viewer"] = "Staff"


class SettingsIn(BaseModel):
    days: list[list] = Field(min_length=7, max_length=7)           # Monday..Sunday: [open 0/1, "09:00", "18:00"]
    alerts: list[list[int]] = Field(min_length=5, max_length=5)    # 5 kinds x [email, text, phone call]
    roles: dict[int, Literal["Owner", "Staff", "Viewer"]] = Field(default_factory=dict)  # user id -> role
    remove: list[int] = Field(default_factory=list, max_length=50)  # user ids taken off the team
    invites: list[InviteIn] = Field(default_factory=list, max_length=50)  # the full list: one left out is withdrawn


@router.put("/settings")
def save_settings(body: SettingsIn, tasks: BackgroundTasks, user: dict = Depends(owner_only)):
    days = []
    for d in body.days:
        if len(d) != 3 or not HHMM.match(str(d[1])) or not HHMM.match(str(d[2])):
            raise HTTPException(422, "Opening hours need a start and end time like 09:00.")
        on = 1 if d[0] else 0
        if on and str(d[1]) >= str(d[2]):
            raise HTTPException(422, "Closing time must be after opening time.")
        days.append([on, str(d[1]), str(d[2])])
    alerts = [[1 if x else 0 for x in (row + [0, 0, 0])[:3]] for row in body.alerts]
    if not any(alerts[2]):
        raise HTTPException(422, "Escalations need at least one way to reach you.")
    if user["id"] in body.remove:
        raise HTTPException(422, "You can't remove yourself from the team.")
    s = get_settings()
    invited = []
    with db.tx() as c:
        for uid, role in body.roles.items():
            if uid in body.remove:
                continue
            if uid == user["id"] and role != "Owner":
                raise HTTPException(422, "You can't remove your own owner role. Make someone else owner first.")
            c.execute("UPDATE users SET role = %s WHERE id = %s", (role, uid))
        if body.remove:
            # removed people are signed out at once: every request looks the user up again
            c.execute("DELETE FROM users WHERE id = ANY(%s)", (body.remove,))
        if not c.execute("SELECT 1 AS x FROM users WHERE role = 'Owner' LIMIT 1").fetchone():
            raise HTTPException(422, "The team needs at least one owner.")
        b = settings_store.get("business", c)
        members = {r["email"].lower() for r in c.execute("SELECT email FROM users")}
        current = {i["email"]: i for i in b.get("invites", []) if isinstance(i, dict)}
        keep, seen = [], set()
        for inv in body.invites:
            e = str(inv.email).strip().lower()
            if e in members or e in seen:
                continue
            seen.add(e)
            if e in current:
                current[e]["role"] = inv.role  # the role is read when the invite is accepted, so a change applies
            else:
                link = f"{s.dashboard_url}/login?invite={make_invite_token(e, inv.role)}"
                mail.invite_email(c, e, user["name"], link, inv.role)
                current[e] = {"email": e, "role": inv.role, "by": user["name"], "at": now().isoformat()}
                invited.append(e)
            keep.append(current[e])
        b.update({"days": days, "alerts": alerts, "invites": keep})
        settings_store.put("business", b, user["name"], c)
    tasks.add_task(mail.send_pending)
    return {"ok": True, "invited": invited}


class TargetsIn(BaseModel):
    """The month's money goal in dollars (the ring on Overview) and the call minutes a month (the meter in the sidebar)."""
    monthly_goal: int | None = Field(default=None, ge=100, le=10_000_000)
    minutes_limit: int | None = Field(default=None, ge=10, le=1_000_000)


@router.put("/settings/targets")
def save_targets(body: TargetsIn, user: dict = Depends(owner_only)):
    new = body.model_dump(exclude_none=True)
    if not new:
        raise HTTPException(422, "Enter a number first.")
    with db.tx() as c:
        settings_store.put("business", settings_store.get("business", c) | new, user["name"], c)
    return {"ok": True} | new


@router.delete("/team/{uid}")
def remove_member(uid: int, user: dict = Depends(owner_only)):
    if uid == user["id"]:
        raise HTTPException(422, "You can't remove yourself.")
    if not db.run("DELETE FROM users WHERE id = %s", (uid,)):
        _404("Team member")
    return {"ok": True}


@router.post("/settings/test-call")
def test_call(user: dict = Depends(owner_only)):
    s = get_settings()
    if not s.phone_alerts_enabled:
        raise HTTPException(409, "Add your Twilio details, the studio number and your own phone number first.")
    sid = phone.place_call(s.owner_phone, phone.test_call_twiml(), status_url=phone.public_url("/api/voice/test-call/status"))
    if not sid:
        raise HTTPException(502, "The test call could not be placed. Check the Twilio details.")
    # the voice webhooks move this on: answered, then verified when 1 is pressed (or failed)
    settings_store.put("phone_test", {"state": "ringing", "sid": sid, "phone": s.owner_phone, "at": now().isoformat()}, user["name"])
    return {"ok": True, "state": "ringing"}


# ---------------------------------------------------------------- emails

def _email_row(c, eid: str | int) -> dict:
    e = c.execute("SELECT * FROM email_log WHERE id = %s FOR UPDATE", (num_id(eid, "e"),)).fetchone()
    if not e:
        _404("Email")
    if e["demo"]:
        raise HTTPException(409, "This is sample data from the design, so it is never sent.")
    return e


# Sending again starts a fresh timeline. The old message id is dropped too, so a late
# report about the earlier message cannot change this one.
_SEND_AGAIN = ("status = 'Queued', attempts = 0, next_attempt_at = now(), last_error = NULL, provider_id = NULL, "
               "sent_at = NULL, delivered_at = NULL, failed_at = NULL")


@router.post("/emails/{eid}/retry")
def retry_email(eid: str, tasks: BackgroundTasks, user: dict = Depends(current_user)):
    with db.tx() as c:
        e = _email_row(c, eid)
        c.execute(f"UPDATE email_log SET {_SEND_AGAIN} WHERE id = %s", (e["id"],))
    tasks.add_task(mail.send_pending)
    return {"ok": True, "sending": mail.enabled()}


class FixIn(BaseModel):
    to: EmailStr


@router.post("/emails/{eid}/resend")
def resend_email(eid: str, body: FixIn, tasks: BackgroundTasks, user: dict = Depends(current_user)):
    """Fix the address and send again. A customer's order is updated to the new address too."""
    to = str(body.to).strip()
    with db.tx() as c:
        e = _email_row(c, eid)
        c.execute(f"UPDATE email_log SET to_email = %s, {_SEND_AGAIN} WHERE id = %s", (to, e["id"]))
        if e["ref"] and e["kind"].startswith("Customer"):
            c.execute("UPDATE orders SET email = %s WHERE number = %s AND lower(coalesce(email, '')) = lower(%s)", (to, e["ref"], e["to_email"]))
    tasks.add_task(mail.send_pending)
    return {"ok": True, "sending": mail.enabled()}


# ---------------------------------------------------------------- calls

class FlagIn(BaseModel):
    flagged: bool


@router.post("/calls/{ref}/flag")
def flag_call(ref: str, body: FlagIn, user: dict = Depends(current_user)):
    if not db.run("UPDATE calls SET analysis = analysis || %s WHERE ref = %s", (db.jsonb({"flagged": body.flagged}), ref)):
        _404("Call")
    return {"ok": True}


@router.get("/calls/{ref}/recording")
def call_recording(ref: str, user: dict = Depends(current_user)):
    """The call's audio, for the play buttons on the Calls and Call screens."""
    c = db.one_row("SELECT analysis->'recording' AS rec FROM calls WHERE ref = %s", (ref,))
    if not c:
        _404("Call")
    rec = c["rec"] or {}
    kept = db.one_row("SELECT mp3 FROM call_audio WHERE call_ref = %s", (ref,)) if rec.get("app") else None     # a call in the phone app
    if kept:
        audio = bytes(kept["mp3"])
    elif rec.get("url"):
        audio = phone.fetch_recording(rec["url"])
        if audio is None:
            raise HTTPException(502, "The recording could not be loaded from the phone provider. Try again.")
    else:
        raise HTTPException(404, "There is no recording of this call.")
    return Response(content=audio, media_type="audio/mpeg", headers={"Cache-Control": "private, no-store"})


@router.post("/calls/{ref}/call-back")
def call_back(ref: str, user: dict = Depends(current_user)):
    """Call the caller back: in the app when they called from it, otherwise by ringing the signed-in owner's phone and
    connecting them."""
    c = db.one_row("SELECT caller_phone, caller_name, user_id FROM calls WHERE ref = %s", (ref,))
    if not c:
        _404("Call")
    app = _ring_in_app(c["user_id"], user, None) if c["user_id"] else None
    if app:
        return {"ringing": False, "phone": "", "app": app}
    number = c["caller_phone"] if len(re.sub(r"\D", "", c["caller_phone"] or "")) >= 8 else ""
    if not number:
        raise HTTPException(409, "This caller's number was hidden, so there is no number to call back.")
    return {"ringing": _ring_and_connect(number, c["caller_name"] or "the caller"), "phone": number, "app": None}


class NoteIn(BaseModel):
    text: str = Field(min_length=1, max_length=1000)


@router.post("/calls/{ref}/notes")
def add_call_note(ref: str, body: NoteIn, user: dict = Depends(current_user)):
    note = {"by": user["name"].split()[0] + ":", "t": body.text.strip(), "at": now().isoformat()}
    if not db.run("""UPDATE calls SET analysis = jsonb_set(analysis, '{notes}', %s || coalesce(analysis->'notes', '[]'::jsonb))
                     WHERE ref = %s""", (db.jsonb([note]), ref)):
        _404("Call")
    return {"ok": True}


# ---------------------------------------------------------------- live calls

@router.post("/live/{ref}/whisper")
def whisper(ref: str, body: NoteIn, user: dict = Depends(current_user)):
    """A private hint for Fin on a live call. The caller never hears it; Fin reads it before its next reply."""
    w = {"t": body.text.strip(), "by": user["name"], "at": now().isoformat()}
    if not db.run("""UPDATE calls SET analysis = jsonb_set(analysis, '{whispers}', coalesce(analysis->'whispers', '[]'::jsonb) || %s)
                     WHERE ref = %s AND status = 'live'""", (db.jsonb([w]), ref)):
        raise HTTPException(409, "That call has ended.")
    call = app_live.LIVE.get(ref)
    if call:
        from_thread.run_sync(call.whisper, w["t"])
    return {"ok": True}


@router.post("/live/{ref}/take")
def take_live_call(ref: str, user: dict = Depends(current_user)):
    """Transfer a live phone call from Fin to the owner's phone. (Calls in the app are taken in the browser: app_call.py.)"""
    c = db.one_row("SELECT provider_sid, status, channel FROM calls WHERE ref = %s", (ref,))
    if not c or c["status"] != "live":
        raise HTTPException(409, "That call has ended.")
    if c["channel"] == "app":
        raise HTTPException(409, "This call is in the app. Take it over from the Live calls screen.")
    s = get_settings()
    if not (s.phone_alerts_enabled and c["provider_sid"]):
        raise HTTPException(409, "Phone transfers need the Twilio settings and your phone number.")
    if not phone.redirect_call(c["provider_sid"], phone.transfer_twiml(f"One moment. I'm passing you to {user['name'].split()[0]} now.")):
        raise HTTPException(502, "The call could not be transferred.")
    db.run("UPDATE calls SET analysis = analysis || %s WHERE ref = %s", (db.jsonb({"taken_by": user["name"]}), ref))
    return {"ok": True}


# ---------------------------------------------------------------- notifications

@router.post("/me/notifications/read")
def mark_notifications_read(user: dict = Depends(current_user)):
    db.run("UPDATE users SET notes_read_at = now() WHERE id = %s", (user["id"],))
    return {"ok": True}
