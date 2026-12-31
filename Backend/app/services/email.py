"""Emails to customers and the owner. Every email is logged first, then sent from the Gmail account connected in the
dashboard (services/mail_account.py), or through Resend when only a Resend key is set.

With neither, the email stays "Queued" and is sent automatically once one of them is set up. What the emails say, and
which can be switched off, is in services/email_types.py.
"""
import base64
import hashlib
import hmac
import html
import logging
import re
import threading
import time
from datetime import timedelta

import httpx
from psycopg import Connection

from .. import db
from ..config import get_settings
from ..timefmt import MONTHS, hhmm, local, local_midnight, now, today_local
from . import email_types, mail_account, phone, settings_store
from .knowledge import QUOTES_URDU, URDU
from .orders import first_name, items_for, latest_link, line_name, money

log = logging.getLogger("deepwork.email")
RESEND_URL = "https://api.resend.com/emails"
MAX_ATTEMPTS = 5             # then the email counts as failed (the Email log says "attempt 3 of 5")
CODE = "Sign-in code"


def enabled(conn: Connection | None = None) -> bool:
    """Emails can go out: a Gmail account is connected, or a Resend key is set."""
    return mail_account.connected(conn) or bool(get_settings().resend_api_key)


def queue(conn: Connection, *, kind: str, to: str, ref: str | None, subject: str, body: str, cta: str = "",
          cta_url: str = "", rows: list[tuple[str, str]] | None = None, type: str = "", user_id: int | None = None) -> int | None:
    """Save an email to the log. It goes out on the next send pass (right after the request, or within a minute).
    None when this type of email is switched off in Settings > Email sending. `user_id`: the app account an email to the
    team is about, so its saved copy goes when that account is deleted."""
    if type and not mail_account.type_on(type, conn):
        return None
    html_body = render_html(subject, body, cta, cta_url, rows)
    row = conn.execute(
        """INSERT INTO email_log (kind, type, to_email, ref, status, subject, body, cta, html, next_attempt_at, user_id)
           VALUES (%s, %s, %s, %s, 'Queued', %s, %s, %s, %s, now(), (SELECT id FROM app_users WHERE id = %s)) RETURNING id""",
        (kind, type, to, ref, subject, body, cta, html_body, user_id),
    ).fetchone()
    return row["id"]


def queue_type(conn: Connection, type: str, *, kind: str, to: str, ref: str | None, cta_url: str = "", second: str | None = None,
               rows: list[tuple[str, str]] | None = None, cta: str | None = None, subject: str | None = None,
               user_id: int | None = None, **values) -> int | None:
    """One of the emails in the setup screen's list, with the words from there."""
    subj, body, button = email_types.fill(type, second, **values)
    return queue(conn, kind=kind, to=to, ref=ref, subject=subject or subj, body=body, cta=button if cta is None else cta,
                 cta_url=cta_url, rows=rows, type=type, user_id=user_id)


def _para(text: str) -> str:
    """One paragraph. In Urdu it starts on the right, and two invisible characters keep a price's dollar sign in front."""
    rtl = URDU.search(text) and not QUOTES_URDU.match(text)
    if rtl:
        text = re.sub(r"\$\d(?:[\d,.]*\d)?", "\u2066\\g<0>\u2069", text)
    side, align = (' dir="rtl"', ";text-align:right") if rtl else ("", "")
    return f'<p{side} style="margin:0 0 12px;font-size:16px;line-height:24px;color:#141413{align}">{html.escape(text)}</p>'


def render_html(subject: str, body: str, cta: str = "", cta_url: str = "", rows: list[tuple[str, str]] | None = None) -> str:
    """The email around the text."""
    esc = html.escape
    table = ""
    if rows:
        trs = "".join(
            f'<tr><td style="padding:8px 0;color:#5E5D59;font-size:14px">{esc(k)}</td>'
            f'<td style="padding:8px 0;text-align:right;font-size:14px;font-weight:600;color:#141413">{esc(v)}</td></tr>' for k, v in rows)
        table = f'<table role="presentation" width="100%" style="border-collapse:collapse;border-top:1px solid #E8E6DC;margin:18px 0">{trs}</table>'
    button = ""
    if cta and cta_url:
        button = (f'<p style="margin:24px 0 0"><a href="{esc(cta_url)}" style="display:inline-block;background:#B5532F;color:#FFFFFF;'
                  f'text-decoration:none;font-weight:600;font-size:15px;padding:12px 18px;border-radius:10px">{esc(cta)}</a></p>')
    paras = "".join(_para(p) for p in body.split("\n") if p.strip())
    app = esc(get_settings().site_url.rstrip("/") + "/get-app")
    return f"""<!doctype html><html><body style="margin:0;background:#FAF9F5;font-family:Inter,Segoe UI,Arial,sans-serif">
<table role="presentation" width="100%" style="background:#FAF9F5;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="560" style="max-width:560px;background:#FFFFFF;border:1px solid #E8E6DC;border-radius:20px;padding:32px">
<tr><td>
<p style="margin:0 0 24px;font-weight:700;font-size:18px;color:#141413"><span style="color:#D97757">&#9679;</span> DeepWork</p>
<h1 style="margin:0 0 16px;font-family:Georgia,serif;font-weight:500;font-size:26px;line-height:32px;color:#141413">{esc(subject)}</h1>
{paras}{table}{button}
<p style="margin:28px 0 0;font-size:13px;line-height:20px;color:#8B897F">DeepWork studio, Karachi. Talk to Fin at any hour in the <a href="{app}" style="color:#8B897F">free DeepWork app</a>.</p>
</td></tr></table></td></tr></table></body></html>"""


def _send_resend(to: str, subject: str, html_body: str, text_body: str) -> tuple[str, str | None, str | None]:
    """Returns (status, provider_id, error)."""
    s = get_settings()
    try:
        r = httpx.post(RESEND_URL, timeout=15, headers={"Authorization": f"Bearer {s.resend_api_key}"},
                       json={"from": s.email_from, "to": [to], "subject": subject, "html": html_body, "text": text_body})
    except httpx.HTTPError as e:
        return "Retrying", None, f"Network error: {e.__class__.__name__}"
    if r.status_code in (200, 201):
        return "Sent", r.json().get("id"), None
    try:
        msg = r.json().get("message") or r.text[:200]
    except ValueError:
        msg = r.text[:200]
    if r.status_code in (400, 422):  # the address or the message was rejected: retrying will not help
        return "Bounced", None, msg
    return "Retrying", None, f"{r.status_code}: {msg}"


class _Resend:
    """The same shape as mail_account.Outbox, for sending through Resend."""

    def __enter__(self):
        return self

    def __exit__(self, *_):
        pass

    def send(self, to: str, subject: str, html_body: str, text_body: str) -> tuple[str, str | None, str | None]:
        return _send_resend(to, subject, html_body, text_body)


def _outbox():
    """(sender, provider name), or (None, "") when nothing is set up."""
    acc = mail_account.account()
    if acc:
        return mail_account.Outbox(acc), "gmail"
    if get_settings().resend_api_key:
        return _Resend(), "resend"
    return None, ""


def team_held(conn: Connection | None = None) -> bool:
    """Close to Gmail's daily limit: emails to the team wait, so customers still get theirs."""
    return mail_account.connected(conn) and mail_account.sent_24h(conn) >= mail_account.WARN_AT


def send_pending(limit: int = 20) -> int:
    """Send queued and retrying emails that are due, customers first. Safe to run from several processes at once."""
    box, provider = _outbox()
    if box is None:
        return 0
    hold_team = False
    if provider == "gmail":
        used = mail_account.sent_24h()
        limit = min(limit, mail_account.LIMIT - used)
        hold_team = used >= mail_account.WARN_AT
        if limit <= 0:
            return 0
    with db.tx() as c:
        rows = c.execute(
            """UPDATE email_log SET attempts = attempts + 1,
                      next_attempt_at = now() + make_interval(mins => least(60, power(2, attempts + 1)::int))
               WHERE id IN (SELECT id FROM email_log
                            WHERE status IN ('Queued', 'Retrying') AND NOT demo AND coalesce(next_attempt_at, now()) <= now()
                              AND NOT (%s AND kind LIKE 'Owner%%')
                            ORDER BY kind LIKE 'Owner%%', id LIMIT %s FOR UPDATE SKIP LOCKED)
               RETURNING id, to_email, subject, body, cta, html, ref, kind, attempts""", (hold_team, limit)).fetchall()
    rows.sort(key=lambda r: (r["kind"].startswith("Owner"), r["id"]))
    sent = 0
    with box:
        for i, e in enumerate(rows):
            html_body = e["html"] or render_html(e["subject"], e["body"], e["cta"], _cta_url(e["kind"], e["ref"]))
            status, pid, err = box.send(e["to_email"], e["subject"], html_body, e["body"])
            if status == "Stop":   # the account itself: give this email and the rest back and try again later
                db.run("""UPDATE email_log SET attempts = greatest(0, attempts - 1), next_attempt_at = now() + interval '15 minutes',
                                 last_error = %s WHERE id = ANY(%s)""", (err, [r["id"] for r in rows[i:]]))
                mail_account.note_problem(err or "")
                log.warning("email: %s; %s emails wait", err, len(rows) - i)
                break
            if status == "Retrying" and e["attempts"] >= MAX_ATTEMPTS:
                status = "Bounced"
            db.run("""UPDATE email_log SET status = %s, provider = %s, provider_id = coalesce(%s, provider_id), last_error = %s,
                             sent_at = CASE WHEN %s = 'Sent' THEN now() ELSE sent_at END,
                             failed_at = CASE WHEN %s = 'Bounced' THEN now() ELSE failed_at END,
                             next_attempt_at = CASE WHEN %s = 'Retrying' THEN next_attempt_at ELSE NULL END
                      WHERE id = %s""", (status, provider, pid, err, status, status, status, e["id"]))
            if status == "Sent":
                sent += 1
                if provider == "gmail" and sent == 1:
                    mail_account.note_problem("")
            elif status == "Bounced" and not e["kind"].startswith("Owner"):
                _alert_failed(e["to_email"], e["ref"], err)
            log.info("email %s to %s: %s %s", e["id"], e["to_email"], status, err or "")
    return sent


def send_soon() -> None:
    """Send what is waiting without holding up the caller (a mail server can take a few seconds)."""
    def run():
        try:
            send_pending()
        except Exception:   # the pass every 30 seconds tries again
            log.exception("sending emails")
    threading.Thread(target=run, daemon=True).start()


def send_code(to: str, code: str) -> bool:
    """The code that signs someone in to the app: sent at once, and logged without the code itself."""
    subject = "Your DeepWork code"
    text = (f"Your code is {code}\nType it in the DeepWork app to sign in. It works for 10 minutes.\n"
            "If you did not ask for it, you can ignore this email.")
    box, provider = _outbox()
    if box is None:
        return False
    with box:
        status, pid, err = box.send(to, subject, render_html(subject, text), text)
    ok = status == "Sent"
    db.run("""INSERT INTO email_log (kind, to_email, status, subject, body, provider, provider_id, attempts, last_error, sent_at, failed_at)
              VALUES (%s, %s, %s, %s, %s, %s, %s, 1, %s, CASE WHEN %s THEN now() END, CASE WHEN %s THEN NULL ELSE now() END)""",
           (CODE, to, "Sent" if ok else "Bounced", subject, "A sign-in code for the app. The code is not kept in the log.",
            provider, pid, err, ok, ok))
    if status == "Stop":
        mail_account.note_problem(err or "")
    return ok


def _alert_failed(to: str, ref: str | None, err: str | None) -> None:
    phone.alert("email_failed", f"An email to {to} could not be delivered.")
    if not settings_store.alert_on("email_failed"):
        return
    s = get_settings()
    with db.tx() as c:
        queue(c, kind="Owner: email failed", to=s.owner_email, ref=ref, subject=f"Email failed: {ref or to}",
              body=f"An email to {to} could not be delivered ({err or 'rejected'}). Check the address and contact the customer another way.",
              cta="Open emails", cta_url=s.dashboard_url + "/emails")


def _cta_url(kind: str, ref: str | None) -> str:
    s = get_settings()
    if kind.startswith("Customer"):
        return f"{s.site_url}/track-order?id={ref}" if ref else s.site_url
    if ref and ref.startswith("e_"):
        return f"{s.dashboard_url}/escalations?id={ref}"
    if "call back" in kind or "message" in kind:
        return s.dashboard_url + "/inbox"
    return s.dashboard_url + "/orders" + (f"?id={ref}" if ref else "")


def verify_webhook(headers: dict, body: bytes) -> bool:
    """Check a Resend (Svix) webhook signature."""
    secret = get_settings().resend_webhook_secret
    if not secret:
        return False
    msg_id, ts, sigs = headers.get("svix-id"), headers.get("svix-timestamp"), headers.get("svix-signature", "")
    if not (msg_id and ts and sigs):
        return False
    try:
        if abs(time.time() - int(ts)) > 300:
            return False
        key = base64.b64decode(secret.split("_", 1)[1] if secret.startswith("whsec_") else secret)
    except (ValueError, TypeError):
        return False
    expected = base64.b64encode(hmac.new(key, f"{msg_id}.{ts}.".encode() + body, hashlib.sha256).digest()).decode()
    return any(hmac.compare_digest(expected, s.split(",", 1)[-1]) for s in sigs.split())


def apply_webhook(event: dict) -> None:
    kind = event.get("type", "")
    eid = (event.get("data") or {}).get("email_id")
    status = {"email.delivered": "Delivered", "email.bounced": "Bounced", "email.complained": "Bounced",
              "email.delivery_delayed": "Retrying", "email.sent": "Sent"}.get(kind)
    if not (eid and status):
        return
    data = event.get("data") or {}
    why = None
    if status == "Bounced":
        bounce = data.get("bounce") if isinstance(data.get("bounce"), dict) else {}
        why = (bounce.get("message") or ("Marked as spam by the receiver" if kind == "email.complained" else "The receiving server refused it"))[:300]
    db.run("""UPDATE email_log SET status = %s,
                     delivered_at = CASE WHEN %s = 'Delivered' THEN now() ELSE delivered_at END,
                     failed_at = CASE WHEN %s = 'Bounced' THEN now() ELSE failed_at END,
                     last_error = coalesce(%s, last_error)
               WHERE provider_id = %s AND status <> 'Delivered'""", (status, status, status, why, eid))


# ---------------------------------------------------------------- the emails the system sends

def app_link(open: str = "") -> str:
    """The page that opens the app (or helps install it), at one of its screens: "callback", "call/c_0123"."""
    return get_settings().site_url.rstrip("/") + "/get-app" + (f"?open={open}" if open else "")


def track_link(number: str) -> str:
    return f"{get_settings().site_url.rstrip('/')}/track-order?id={number}"


def date_words(dt) -> str:
    d = local(dt)
    return f"{d.day} {d.strftime('%B')}"


def service_words(items: list[dict]) -> str:
    return " + ".join(i["name"] for i in items) or "your project"


def price_words(items: list[dict]) -> str:
    total = sum(i["price_cents"] or 0 for i in items)
    quote = any(i["price_cents"] is None for i in items) or not items
    if quote:
        return money(total) + " plus a quote" if total else "price on quote"
    return money(total)


def balance_cents(order: dict, items: list[dict]) -> int:
    """What is still to pay: all of it, the second half, or nothing."""
    total = sum(i["price_cents"] or 0 for i in items)
    return {0: total, 1: total - round(total / 2), 2: 0}[order["paid_state"]]


def order_rows(items: list[dict], extra: list[tuple[str, str]] | None = None) -> list[tuple[str, str]]:
    rows = [(line_name(i), money(i["price_cents"])) for i in items]
    total = sum(i["price_cents"] or 0 for i in items)
    rows.append(("Total", money(total) + (" + quote" if any(i["price_cents"] is None for i in items) else "")))
    return rows + (extra or [])


def order_emails(conn: Connection, order: dict, items: list[dict]) -> None:
    """Customer confirmation plus the owner alert for a new order or request."""
    s = get_settings()
    num, name = order["number"], order["customer_name"]
    if order.get("email"):
        first = first_name(name)
        queue_type(conn, "confirm", kind="Customer confirmation", to=order["email"], ref=num, cta_url=track_link(num),
                   rows=order_rows(items, [("Order number", num)]), subject=f"Your order {num} is saved" if first == "there" else None,
                   name=first, order=num, service=service_words(items), price=price_words(items))
    total = money(sum(i["price_cents"] or 0 for i in items))
    review = order["status"] == "Needs review"
    if review:
        phone.alert("needs_review", f"Order {num} from {name} needs your review ({total}).")
    else:
        phone.alert("new_order", f"New order {num} from {name}, {total}.")
    if not settings_store.alert_on("needs_review" if review else "new_order"):
        return
    quote = review and any(i["price_cents"] is None for i in items)
    at = hhmm(order["created_at"])
    on_call = order["source"] == "Phone" or order.get("call_ref")
    how = None if on_call else {"Website": f"It came through the website at {at}.", "App": f"It came through the app at {at}.",
                                "Email": f"It was added by hand at {at}."}[order["source"]] + " Confirm it within one working day."
    if review and not quote:
        why = order["review_reason"].rstrip(".")
        how = (how or f"Fin took it on a call at {at}. Confirm it within one working day.") + f" Needs a look first: {why[0].lower() + why[1:]}."
    kind = "Owner: new quote request" if quote else "Owner: order needs review" if review else "Owner: new order"
    queue_type(conn, "neworder", kind=kind, to=s.owner_email, ref=num, cta_url=f"{s.dashboard_url}/orders?id={num}", second=how,
               rows=order_rows(items), subject=f"New quote request {num} from {name}" if quote else None,
               name=name, order=num, service=service_words(items), price=price_words(items), time=at)


def escalation_email(conn: Connection, esc: dict) -> None:
    phone.alert("escalation", f"{esc['customer_name']} needs a person: {esc['reason'].lower()}.")
    if not settings_store.alert_on("escalation"):
        return
    s = get_settings()
    short = ((esc.get("data") or {}).get("short") or "").rstrip(".")
    reason = esc["reason"].rstrip(".") + (f". {short}" if short and short.lower() != esc["reason"].lower() else "")
    queue_type(conn, "escalation", kind="Owner: escalation", to=s.owner_email, ref=esc["ref"],
               cta_url=f"{s.dashboard_url}/escalations?id={esc['ref']}", user_id=(esc.get("data") or {}).get("app_user"),
               name=esc["customer_name"], time=hhmm(esc["created_at"]), reason=reason)


def callback_email(conn: Connection, name: str, number: str, when: str, topic: str, ref: str | None = None,
                   was: str | None = None, user_id: int | None = None) -> None:
    """Tell the owner about a call back to make; `was` when the caller moved an earlier booking."""
    said = f"{name} moved their call back to {when} (was {was})." if was else f"{name} booked a call back for {when}."
    phone.alert("callback", said)
    if not settings_store.alert_on("callback"):
        return
    s = get_settings()
    queue(conn, kind="Owner: call back needed", to=s.owner_email, ref=ref,
          subject=f"Call back moved: {name}" if was else f"Call back needed: {name}",
          body=said + (f" About: {topic}." if topic else ""), cta="Open in inbox",
          cta_url=s.dashboard_url + "/inbox", rows=[("Phone", number), ("When", when)] + ([("Was", was)] if was else []), user_id=user_id)


def busy_line_email(conn: Connection, name: str, number: str, said: str) -> None:
    """Fin could not ring back a caller who found every line busy: a person needs to (see services/busy_line.py)."""
    phone.alert("callback", f"{name} rang while every line was busy and Fin could not reach them. Please call {number}.")
    if not settings_store.alert_on("callback"):
        return
    s = get_settings()
    queue(conn, kind="Owner: call back needed", to=s.owner_email, ref=None, subject=f"Call back needed: {name}",
          body=said, cta="Open in inbox", cta_url=s.dashboard_url + "/inbox", rows=[("Phone", number), ("When", "as soon as you can")])


def message_email(conn: Connection, name: str, contact: str, topic: str, body: str, user_id: int | None = None) -> None:
    s = get_settings()
    queue(conn, kind="Owner: new message", to=s.owner_email, ref=None, subject=f"New message: {name}",
          body=f"{name} wrote about {topic.lower() or 'something'}: {body}", cta="Open in inbox", cta_url=s.dashboard_url + "/inbox",
          rows=[("Reply to", contact)], user_id=user_id)


def status_email(conn: Connection, order: dict) -> None:
    """Tell the customer when their order reaches the next stage, is ready for review or is delivered."""
    if not order.get("email"):
        return
    num, stage = order["number"], order["status"]
    items = items_for(conn, [order["id"]])[order["id"]]
    link = latest_link(conn, order["id"])      # the files or the first version, when the team put a link in a note
    common = {"kind": "Customer update", "to": order["email"], "ref": num, "name": first_name(order["customer_name"]),
              "order": num, "service": service_words(items)}
    if stage in ("Confirmed", "In progress"):
        due = order.get("due_date")
        by = f" It should be ready by {due.day} {MONTHS[due.month - 1]}." if due else ""
        note = f"{order['coordinator'] or 'The team'} looks after it." + by if stage == "Confirmed" else "The team has started work on it." + by
        queue_type(conn, "status", cta_url=track_link(num), stage=stage, note=note, **common)
    elif stage == "In review":
        second = None if link else "Reply to this email with your notes. Two rounds of changes are included."
        queue_type(conn, "review", cta_url=link or track_link(num), second=second, **common)
    elif stage == "Delivered":
        left = balance_cents(order, items)
        due = money(left) if left else "nothing, it is paid in full"
        second = None if link else f"Balance due: {due}. {order['coordinator'] or 'The team'} will send you the files."
        queue_type(conn, "delivered", cta_url=link or track_link(num), second=second, cta=None if link else "Track your order", due=due, **common)


def receipt_email(conn: Connection, order: dict, before: int) -> None:
    """The team marked a payment as received. `before` is the paid state it had."""
    items = items_for(conn, [order["id"]])[order["id"]]
    was, left = balance_cents({"paid_state": before}, items), balance_cents(order, items)
    if not order.get("email") or was <= left:
        return
    queue_type(conn, "receipt", kind="Customer receipt", to=order["email"], ref=order["number"], name=first_name(order["customer_name"]),
               amount=money(was - left), order=order["number"])


def callback_booked_email(conn: Connection, to: str, name: str, when: str, person: str) -> None:
    """To the customer: their call back is booked (or moved)."""
    queue_type(conn, "callback", kind="Customer call back", to=to, ref=None, cta_url=app_link("callback"), name=first_name(name),
               time=when, person=person)


def callback_reminder_email(conn: Connection, to: str, name: str, at: str, person: str) -> None:
    """To the customer, an hour before their call back."""
    subject, _, button = email_types.fill("callback", time="today at " + at)
    queue(conn, kind="Customer call back", to=to, ref=None, subject=f"Your call back is today at {at}",
          body=f"Hi {first_name(name)}, {person} will call you today at {at}.\nNeed another time? Change it in the app.",
          cta=button, cta_url=app_link("callback"), type="callback")


def summary_email(conn: Connection, to: str, call: dict, agreed: str) -> None:
    """To the customer after a call with Fin, with what was agreed."""
    if not agreed:
        return
    app = call.get("channel") == "app"   # only calls made in the app can be opened there
    queue_type(conn, "summary", kind="Customer call summary", to=to, ref=call["ref"], cta_url=app_link("call/" + call["ref"]) if app else "",
               cta=None if app else "", date=date_words(call["started_at"]), name=first_name(call.get("caller_name") or ""), summary=agreed)


def app_link_email(conn: Connection, to: str) -> None:
    queue_type(conn, "applink", kind="App download link", to=to, ref=None, cta_url=app_link())


DAILY_AT = 19   # "Daily summary at 7 pm"


def daily_summary() -> bool:
    """At 7 pm the owner gets the day in one email, if they switched it on. Once a day, whatever restarts happen."""
    if local(now()).hour < DAILY_AT or not mail_account.type_on("daily"):
        return False
    s = get_settings()
    day = today_local()
    t0 = local_midnight(day)
    with db.tx() as c:
        c.execute("SELECT pg_advisory_xact_lock(724202)")
        if c.execute("SELECT 1 AS x FROM email_log WHERE kind = 'Owner: daily summary' AND ref = %s", (day.isoformat(),)).fetchone():
            return False
        calls = c.execute("SELECT count(*) AS n FROM calls WHERE started_at >= %s", (t0,)).fetchone()["n"]
        o = c.execute("""SELECT count(DISTINCT o.id) AS n, coalesce(sum(i.price_cents), 0) AS cents FROM orders o
                         LEFT JOIN order_items i ON i.order_id = o.id WHERE o.created_at >= %s AND o.status <> 'Cancelled'""", (t0,)).fetchone()
        late = c.execute("""SELECT count(*) AS n FROM orders WHERE due_date <= %s AND status NOT IN ('Delivered', 'Cancelled')""",
                         (day + timedelta(days=2),)).fetchone()["n"]
        queue_type(c, "daily", kind="Owner: daily summary", to=s.owner_email, ref=day.isoformat(), cta_url=s.dashboard_url,
                   calls=calls, orders=o["n"], value=money(o["cents"]), late=late)
    return True


def reply_email(conn: Connection, to: str, name: str, text: str, by: str, user_id: int | None = None) -> None:
    """A reply typed in the dashboard inbox."""
    queue(conn, kind="Reply to customer", to=to, ref=None, subject="Re: your message to DeepWork",
          body=text.strip() + ("" if by.split()[0] in text else f"\n{by}, DeepWork"), user_id=user_id)


def invite_email(conn: Connection, to: str, by: str, link: str, role: str = "Staff") -> None:
    can = ("where the team handles orders, calls and messages" if role != "Viewer"
           else "as a Viewer, so you can see orders, calls and messages without changing them")
    queue(conn, kind="Team invite", to=to, ref=None, subject="You're invited to the DeepWork dashboard",
          body=f"{by} invited you to the DeepWork dashboard, {can}. "
               "Choose a password with the button below. The link works for 7 days.",
          cta="Set your password", cta_url=link)
