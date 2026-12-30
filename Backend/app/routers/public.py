"""Endpoints for the public website: order tracking, the project form, contact messages, call-backs and the chat."""
import re
from datetime import date, datetime, timedelta

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, EmailStr, Field, ValidationError

from .. import db
from ..config import get_settings
from ..deps import chat_limit, forms_limit, lookup_limit, visit_limit
from ..services import activity, app_link, assistant, callbacks, orders, settings_store, visits
from ..services import email as mail
from ..timefmt import day_month, local, mmss, now, tz, WEEKDAYS, MONTHS

router = APIRouter(prefix="/api/public", tags=["website"])

ORDER_RE = re.compile(r"^DW-\d{4}-\d{4}$")
# The project form's choices: [label, starting price in dollars (0 = quote), typical days]
# The project form's choices and the catalogue services each one is priced from (the lowest price among them).
PROJECT_TYPES = [
    ["Website", ["WEB-001", "WEB-002"]], ["Online store", ["WEB-003"]], ["AI chatbot or voice agent", ["AI-001"]],
    ["Dashboard or data", ["DS-001"]], ["Video editing", ["VID-001"]], ["Animation", ["ANI-001"]],
    ["Brand or graphic design", ["GFX-001"]], ["App or UI/UX design", ["MOR-001"]], ["Something else", []],
]


def project_prices(c) -> list[tuple[str, int | None]]:
    """Each project choice with its starting price in cents from the dashboard's catalogue (None: a person quotes)."""
    rows = {r["code"]: r for r in c.execute("SELECT code, price_cents, availability FROM services")}
    out = []
    for name, codes in PROJECT_TYPES:
        cents = [rows[k]["price_cents"] for k in codes if k in rows and rows[k]["availability"] != "paused" and rows[k]["price_cents"]]
        out.append((name, min(cents) if cents else None))
    return out
GOALS = ["More sales or bookings", "Look more professional", "Save time", "Launch something new", "Something else"]
BUDGETS = ["Under $500", "$500 to $1,500", "$1,500 to $5,000", "$5,000 or more", "Not sure yet"]
TIMINGS = ["As soon as possible", "Within two weeks", "Within a month", "I am flexible"]
STATUS_COLORS = {"New": ["#EFEDE6", "#5E5D59"], "Needs review": ["#EFEDE6", "#5E5D59"], "Confirmed": ["#E4EEF7", "#38668F"],
                 "In progress": ["#FBEDE6", "#8A3E22"], "In review": ["#F3EEF8", "#5E4A7A"], "Delivered": ["#EEF3E8", "#3F4B30"]}


@router.get("/orders/{number}", dependencies=[Depends(lookup_limit)])
def track_order(number: str):
    number = number.strip().upper()
    if not ORDER_RE.match(number):
        raise HTTPException(404, "We could not find that order number.")
    view = orders.tracking_view(number)
    if not view:
        raise HTTPException(404, "We could not find that order number.")
    # Extra fields for the chat widget's order card
    with db.tx() as c:
        o = c.execute("SELECT id, due_date FROM orders WHERE number = %s", (number,)).fetchone()
        note = c.execute("SELECT text FROM order_events WHERE order_id = %s AND kind = 'note' ORDER BY created_at DESC LIMIT 1", (o["id"],)).fetchone()
    due = o["due_date"]
    view.update({
        "number": number,
        "service": " + ".join(i[0] for i in view["items"]) or "Your project",
        "ini": "".join(w[0] for w in view["coord"].split()[:2]).upper(),
        "note": note["text"] if note else view["headline"] + ".",
        "eta": f"{WEEKDAYS[due.weekday()]} {due.day} {MONTHS[due.month - 1]}" if due else "To be confirmed",
        "colors": STATUS_COLORS.get(view["status"], ["#EFEDE6", "#5E5D59"]),
    })
    return view


# The orders the design's "Try a sample" row offers; other demo orders fill in after them
SAMPLE_ORDERS = ["DW-2026-0042", "DW-2026-0056", "DW-2026-0060"]


@router.get("/track-samples")
def track_samples():
    """Up to three sample orders for "Try a sample" on the order tracker. Demo data only, so a customer's order is
    never offered, and the row goes away once the demo data is cleared."""
    with db.tx() as c:
        rows = c.execute("SELECT number FROM orders WHERE demo AND status <> 'Cancelled' "
                         "ORDER BY number <> ALL(%s), number LIMIT 3", (SAMPLE_ORDERS,)).fetchall()
    out = []
    for r in rows:
        view = orders.tracking_view(r["number"])
        if view:
            out.append({"number": r["number"], **view})
    return out


class ProjectRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    picks: list[int] = Field(min_length=1, max_length=9)
    goal: int = Field(ge=0, lt=len(GOALS))
    vibe: list[str] = Field(default_factory=list, max_length=3)
    budget: int = Field(ge=0, lt=len(BUDGETS))
    when: int = Field(ge=0, lt=len(TIMINGS))
    desc: str = Field(min_length=20, max_length=5000)
    email: EmailStr
    phone: str = Field(default="", max_length=40)
    agree: bool


@router.post("/requests", dependencies=[Depends(forms_limit)])
def project_request(body: ProjectRequest, tasks: BackgroundTasks):
    if not body.agree:
        raise HTTPException(422, "Tick the box to send your request.")
    picks = sorted({p for p in body.picks if 0 <= p < len(PROJECT_TYPES)})
    if not picks:
        raise HTTPException(422, "Pick at least one thing to make.")
    rush = body.when == 0
    with db.tx() as c:
        prices = project_prices(c)
    items = [prices[p] for p in picks]
    base = sum(c or 0 for _, c in items)
    if rush and base:
        items.append(("Rush delivery (+25%)", round(base * 0.25)))
    brief = {"goal": GOALS[body.goal], "feel": body.vibe[:3], "budget": BUDGETS[body.budget], "timing": TIMINGS[body.when],
             "about": body.desc.strip(), "making": [PROJECT_TYPES[p][0] for p in picks]}
    reason = "Sent through the project form. A person confirms the scope and sends a written quote."
    if any(c is None for _, c in items):
        reason = "Includes custom work that a person must quote."
    with db.tx() as c:
        order = orders.create_order(c, name=body.name.strip(), source="Website", items=items, email=str(body.email),
                                    phone=body.phone.strip() or None, brief=brief, force_review=reason, rush=rush, actor="Website")
        its = orders.items_for(c, [order["id"]])[order["id"]]
        mail.order_emails(c, order, its)
    tasks.add_task(mail.send_pending)
    return {"number": order["number"], "status": order["status"]}


class ContactMessage(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    topic: str = Field(default="Something else", max_length=60)
    body: str = Field(min_length=2, max_length=5000)
    email: EmailStr
    # "contact": the Contact page; "brief": the "Send a written brief" button (QuickBrief)
    source: str = Field(default="contact", pattern=r"^(contact|brief)$")


@router.post("/contact", dependencies=[Depends(forms_limit)])
def contact(body: ContactMessage, tasks: BackgroundTasks):
    name = body.name.strip()
    found = re.search(r"DW-\d{4}-\d{4}", body.body.upper())
    brief = body.source == "brief"
    facts = [["About", body.topic], ["Came from", "Written brief" if brief else "Contact form"]]
    if found:
        facts.insert(0, ["Order", found.group(0)])
    first = name.split()[0]
    ini = "".join(w[0] for w in name.split()[:2]).upper()
    with db.tx() as c:
        me = settings_store.owner_first_name(c)
        replies = [
            f"Hi {first}, thanks for your message. I'll look into it and get back to you today. {me}, DeepWork",
            f"Hello {first}. Thanks for getting in touch. Could you tell me a little more so I can help? {me}",
            f"Hi {first}! Got your message, on it. {me}",
        ]
        row = c.execute(
            """INSERT INTO inbox_messages (kind, name, email, contact, body, facts, replies, data, order_number)
               VALUES ('Message', %s, %s, %s, %s, %s, %s, %s, %s) RETURNING id""",
            (name, str(body.email), str(body.email), body.body.strip(), db.jsonb(facts), db.jsonb(replies), db.jsonb({"ini": ini}),
             found.group(0) if found else None)).fetchone()
        mail.message_email(c, name, str(body.email), body.topic, body.body.strip())
    tasks.add_task(mail.send_pending)
    # the reference the page shows under "Sent to the team" (the brief's thank-you shows a BR- reference)
    return {"ok": True, "ref": f"{'BR' if brief else 'MSG'}-{local(now()).year}-{row['id']:04d}"}


@router.get("/callbacks/availability", dependencies=[Depends(lookup_limit)])
def callback_availability(start: date | None = Query(default=None), days: int = Query(default=14, ge=1, le=60)):
    return callbacks.availability(start, days)


class CallbackBooking(BaseModel):
    name: str = Field(default="", max_length=120)
    phone: str = Field(min_length=6, max_length=40)
    date: date
    time: str = Field(pattern=r"^\d\d:\d\d$")
    topic: str = Field(default="", max_length=120)
    source: str = Field(default="website", pattern=r"^(website|assistant|contact|callback)$")
    # "Change the time": the earlier booking's id and key, from its answer
    replaces: int | None = None
    key: str = Field(default="", max_length=64)


@router.post("/callbacks", dependencies=[Depends(forms_limit)])
def book_callback(body: CallbackBooking, tasks: BackgroundTasks):
    try:
        out = callbacks.book(name=body.name, phone=body.phone, day=body.date, hhmm=body.time, topic=body.topic, source=body.source,
                             replaces=body.replaces, key=body.key)
    except callbacks.SlotTaken as e:
        raise HTTPException(409, str(e))
    except callbacks.BadSlot as e:
        raise HTTPException(422, str(e))
    tasks.add_task(mail.send_pending)
    return out


class AppLinkIn(BaseModel):
    to: str = Field(min_length=3, max_length=200)   # an email address or a phone number


@router.post("/app-link", dependencies=[Depends(forms_limit)])
def send_app_link(body: AppLinkIn, tasks: BackgroundTasks):
    """"Send me the link" in the get-the-app dialog."""
    try:
        out = app_link.send(body.to)
    except app_link.CantSend as e:
        raise HTTPException(e.code, str(e))
    tasks.add_task(mail.send_pending)
    return out


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)
    session_id: str | None = None
    page: str = Field(default="", max_length=200)


@router.post("/assistant", dependencies=[Depends(chat_limit)])
async def chat(body: ChatIn):
    return await assistant.reply(body.message, body.session_id, body.page)


class RateIn(BaseModel):
    message_id: int
    session_id: str
    value: int


@router.post("/assistant/rate", dependencies=[Depends(chat_limit)])
def chat_rate(body: RateIn):
    return {"ok": assistant.rate(body.message_id, body.session_id, body.value)}


@router.get("/catalogue")
def public_catalogue():
    rows = db.all_rows("SELECT code, name, area, price_label, days, availability FROM services WHERE availability <> 'paused' ORDER BY sort, id")
    return {"services": rows}


def fin_answering() -> bool:
    """Fin picks up calls: the phone line is set up and nobody has paused Fin from the dashboard."""
    s = get_settings()
    if not (s.voice_enabled and s.twilio_phone_number):
        return False
    until = settings_store.get("agent").get("paused_until")
    if until:
        try:
            return datetime.fromisoformat(until) <= now()
        except ValueError:
            return True
    return True


@router.get("/site")
def site_settings(response: Response):
    """Website texts the owner edits in the dashboard (headline, phone number, notice bar, which sections show) and,
    for the green line above the headline, how many callers are talking to Fin and whether Fin is answering at all.
    "owner" is the first name the forms promise a reply from ("Amina will call you")."""
    w = settings_store.get("website")
    live = db.one_row("SELECT count(*) AS n FROM calls WHERE status = 'live'")["n"]
    response.headers["Cache-Control"] = "public, max-age=10"
    # Opening hours from the dashboard's Settings (Monday..Sunday: [open?, opens, closes]) in the studio's time zone,
    # so the footer, the About page and the contact page say when people reply.
    zone = get_settings().timezone
    return {k: w.get(k) for k in ("hl", "sub", "tg", "bannerText")} | {
        "phone": settings_store.public_phone(w), "live_calls": live, "answering": fin_answering(), "owner": settings_store.owner_first_name(),
        "ownerName": settings_store.owner_name(), "email": get_settings().contact_email,
        "hours": settings_store.business_days(), "tz": zone, "tzLabel": now().astimezone(tz()).tzname() or zone,
        "services": site_services(), "app": app_link.stores()}


def site_services() -> list[dict]:
    """The dashboard's catalogue as the website shows it. A paused service is listed without its price."""
    out = []
    for r in db.all_rows("SELECT code, price_cents, price_label, days, availability FROM services ORDER BY sort, id"):
        paused = r["availability"] == "paused"
        out.append({"code": r["code"], "price": None if paused else r["price_label"], "cents": None if paused else r["price_cents"],
                    "days": r["days"], "av": r["availability"]})
    return out


@router.get("/studio-feed")
def studio_feed(response: Response):
    """"Happening now" on the About page: what Fin and the team did in the last three days, from the real calls,
    orders and call backs, with nothing that names a customer. events is empty when nothing happened lately; the page
    then leaves the list out rather than show made-up events."""
    response.headers["Cache-Control"] = "public, max-age=30"
    return {"events": activity.recent()}


STATS_DAYS = 14


def _n(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


@router.get("/phone-stats")
def phone_stats(response: Response):
    """"Our phone line, the last two weeks" on the home page, from the real calls and orders. calls is 0 when there
    is nothing to show yet; the website then leaves the section out rather than show made-up numbers."""
    since = now() - timedelta(days=STATS_DAYS)
    with db.tx() as c:
        calls = c.execute("""SELECT outcome, duration_sec, caller_phone, started_at FROM calls
                             WHERE status = 'ended' AND started_at >= %s ORDER BY started_at""", (since,)).fetchall()
        cents = c.execute("""SELECT coalesce(sum(i.price_cents), 0) AS cents FROM order_items i JOIN orders o ON o.id = i.order_id
                             WHERE o.created_at >= %s AND o.status <> 'Cancelled'""", (since,)).fetchone()["cents"]
    response.headers["Cache-Control"] = "public, max-age=300"
    n = len(calls)
    if not n:
        return {"days": STATS_DAYS, "calls": 0}
    count = {o: sum(1 for r in calls if r["outcome"] == o) for o in
             ("Question answered", "Order taken", "Hung up early", "Call back booked", "Handed to a person")}
    durs = [r["duration_sec"] for r in calls if r["duration_sec"]]
    avg = round(sum(durs) / len(durs)) if durs else 0
    # Callers who hung up early and rang again later in the same two weeks.
    later: dict[str, datetime] = {}
    for r in calls:
        later[r["caller_phone"]] = r["started_at"]
    hung = [r for r in calls if r["outcome"] == "Hung up early"]
    back = sum(1 for r in hung if r["caller_phone"] not in ("Unknown", "") and later[r["caller_phone"]] > r["started_at"])
    rang_back = "" if not back else " Most rang back later." if back * 2 > len(hung) else (
        " One rang back later." if back == 1 else f" {back} rang back later.")
    q, o, h, b, p = (count[k] for k in count)
    outcomes = [
        ["Questions answered", q, f"Fin answered {_n(q, 'call', 'calls')} straight from the knowledge base, with no order needed."],
        ["Orders taken", o, f"{_n(o, 'call', 'calls')} ended with an order saved to the dashboard."],
        ["Hung up early", h, f"{_n(h, 'caller', 'callers')} hung up before the call finished." + rang_back],
        ["Call back booked", b, f"{_n(b, 'caller', 'callers')} asked a person to ring them back at a set time."],
        ["Handed to a person", p, f"{_n(p, 'call', 'calls')} went straight to our team."],
    ]
    return {"days": STATS_DAYS, "calls": n, "orders": o, "avg_sec": avg, "avg": mmss(avg), "priced_cents": cents,
            "outcomes": outcomes}


class VisitIn(BaseModel):
    view: str = Field(pattern=r"^[A-Za-z0-9_-]{8,64}$")
    visitor: str = Field(pattern=r"^[A-Za-z0-9_-]{8,64}$")
    path: str = Field(min_length=1, max_length=300)
    depth: int = Field(default=0, ge=0, le=100)
    call: bool = False


@router.post("/visit", status_code=204, dependencies=[Depends(visit_limit)])
async def visit(request: Request):
    """A page view from the website (see services/visits.py). The body is JSON sent as plain text, which lets the
    browser send the last report while the page closes."""
    raw = await request.body()
    if len(raw) > 2000:
        raise HTTPException(413, "Too large.")
    try:
        body = VisitIn.model_validate_json(raw)
    except ValidationError:
        raise HTTPException(422, "That is not a page view.")
    await run_in_threadpool(visits.record, body.view, body.visitor, body.path, body.depth, body.call,
                            request.headers.get("user-agent", ""))
    return Response(status_code=204)
