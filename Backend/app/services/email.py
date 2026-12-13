"""Emails to customers and the owner. Every email is logged first, then sent through Resend.

Without RESEND_API_KEY the email stays "Queued" and is sent automatically once a key is configured.
"""
import base64
import hashlib
import hmac
import html
import logging
import time

import httpx
from psycopg import Connection

from .. import db
from ..config import get_settings
from . import phone, settings_store
from .orders import first_name, money

log = logging.getLogger("deepwork.email")
RESEND_URL = "https://api.resend.com/emails"
MAX_ATTEMPTS = 5             # then the email counts as failed (the Email log says "attempt 3 of 5")


def queue(conn: Connection, *, kind: str, to: str, ref: str | None, subject: str, body: str, cta: str = "",
          cta_url: str = "", rows: list[tuple[str, str]] | None = None) -> int:
    """Save an email to the log. It goes out on the next send pass (right after the request, or within a minute)."""
    html_body = render_html(subject, body, cta, cta_url, rows, settings_store.public_phone(conn=conn))
    row = conn.execute(
        """INSERT INTO email_log (kind, to_email, ref, status, subject, body, cta, html, next_attempt_at)
           VALUES (%s, %s, %s, 'Queued', %s, %s, %s, %s, now()) RETURNING id""",
        (kind, to, ref, subject, body, cta, html_body),
    ).fetchone()
    return row["id"]


def render_html(subject: str, body: str, cta: str = "", cta_url: str = "", rows: list[tuple[str, str]] | None = None,
                phone_number: str | None = None) -> str:
    """The email around the text. The footer gives the number customers call (see settings_store.public_phone)."""
    esc = html.escape
    phone_number = phone_number or settings_store.public_phone()
    table = ""
    if rows:
        trs = "".join(
            f'<tr><td style="padding:8px 0;color:#5E5D59;font-size:14px">{esc(k)}</td>'
            f'<td style="padding:8px 0;text-align:right;font-size:14px;font-weight:600;color:#141413">{esc(v)}</td></tr>' for k, v in rows)
        table = f'<table role="presentation" width="100%" style="border-collapse:collapse;border-top:1px solid #E8E6DC;margin:18px 0">{trs}</table>'
    button = ""
    if cta and cta_url:
        button = (f'<p style="margin:24px 0 0"><a href="{esc(cta_url)}" style="display:inline-block;background:#141413;color:#FAF9F5;'
                  f'text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:12px">{esc(cta)}</a></p>')
    paras = "".join(f'<p style="margin:0 0 12px;font-size:16px;line-height:24px;color:#141413">{esc(p)}</p>' for p in body.split("\n") if p.strip())
    return f"""<!doctype html><html><body style="margin:0;background:#FAF9F5;font-family:Inter,Segoe UI,Arial,sans-serif">
<table role="presentation" width="100%" style="background:#FAF9F5;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="560" style="max-width:560px;background:#FFFFFF;border:1px solid #E8E6DC;border-radius:20px;padding:32px">
<tr><td>
<p style="margin:0 0 24px;font-weight:700;font-size:18px;color:#141413"><span style="color:#D97757">&#9679;</span> DeepWork</p>
<h1 style="margin:0 0 16px;font-family:Georgia,serif;font-weight:500;font-size:26px;line-height:32px;color:#141413">{esc(subject)}</h1>
{paras}{table}{button}
<p style="margin:28px 0 0;font-size:13px;line-height:20px;color:#8B897F">DeepWork studio, Karachi. Call {esc(phone_number)} at any hour.</p>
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


def send_pending(limit: int = 20) -> int:
    """Send queued and retrying emails that are due. Safe to run from several processes at once."""
    if not get_settings().email_enabled:
        return 0
    with db.tx() as c:
        rows = c.execute(
            """UPDATE email_log SET attempts = attempts + 1,
                      next_attempt_at = now() + make_interval(mins => least(60, power(2, attempts + 1)::int))
               WHERE id IN (SELECT id FROM email_log
                            WHERE status IN ('Queued', 'Retrying') AND NOT demo AND coalesce(next_attempt_at, now()) <= now()
                            ORDER BY id LIMIT %s FOR UPDATE SKIP LOCKED)
               RETURNING id, to_email, subject, body, cta, html, ref, kind, attempts""", (limit,)).fetchall()
    sent = 0
    for e in rows:
        html_body = e["html"] or render_html(e["subject"], e["body"], e["cta"], _cta_url(e["kind"], e["ref"]))
        status, pid, err = _send_resend(e["to_email"], e["subject"], html_body, e["body"])
        if status == "Retrying" and e["attempts"] >= MAX_ATTEMPTS:
            status = "Bounced"
        db.run("""UPDATE email_log SET status = %s, provider_id = coalesce(%s, provider_id), last_error = %s,
                         sent_at = CASE WHEN %s = 'Sent' THEN now() ELSE sent_at END,
                         failed_at = CASE WHEN %s = 'Bounced' THEN now() ELSE failed_at END,
                         next_attempt_at = CASE WHEN %s = 'Retrying' THEN next_attempt_at ELSE NULL END
                  WHERE id = %s""", (status, pid, err, status, status, status, e["id"]))
        if status == "Sent":
            sent += 1
        elif status == "Bounced" and not e["kind"].startswith("Owner"):
            _alert_failed(e["to_email"], e["ref"], err)
        log.info("email %s to %s: %s %s", e["id"], e["to_email"], status, err or "")
    return sent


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

def order_rows(items: list[dict], extra: list[tuple[str, str]] | None = None) -> list[tuple[str, str]]:
    rows = [(i["name"], money(i["price_cents"])) for i in items]
    total = sum(i["price_cents"] or 0 for i in items)
    rows.append(("Total", money(total) + (" + quote" if any(i["price_cents"] is None for i in items) else "")))
    return rows + (extra or [])


def order_emails(conn: Connection, order: dict, items: list[dict]) -> None:
    """Customer confirmation plus the owner alert for a new order or request."""
    s = get_settings()
    num, name = order["number"], order["customer_name"]
    first = first_name(name)
    track = f"{s.site_url}/track-order?id={num}"
    if order.get("email"):
        if order["source"] == "Phone":
            subject, body = f"Your order {num}", f"Hi {first}, thanks for ordering by phone. Here is what Fin wrote down. Reply if anything looks wrong."
        elif order["status"] == "Needs review":
            subject, body = f"We have your request, {num}", f"Hi {first}, thanks for your request. A person will reply within one working day with your quote."
        else:
            subject, body = f"Your order {num}", f"Hi {first}, thanks for your order. Here is a summary and your order number."
        queue(conn, kind="Customer confirmation", to=order["email"], ref=num, subject=subject, body=body,
              cta="Track your order", cta_url=track, rows=order_rows(items, [("Order number", num)]))
    names = ", ".join(i["name"] for i in items) or "a project"
    dash = f"{s.dashboard_url}/orders?id={num}"
    total = money(sum(i["price_cents"] or 0 for i in items))
    if order["status"] == "Needs review":
        phone.alert("needs_review", f"Order {num} from {name} needs your review ({total}).")
    else:
        phone.alert("new_order", f"New order {num} from {name}, {total}.")
    via = {"Phone": "on a call with Fin", "Website": "through the website", "Email": "by email"}[order["source"]]
    if order["status"] == "Needs review" and any(i["price_cents"] is None for i in items):
        if settings_store.alert_on("needs_review"):
            queue(conn, kind="Owner: new quote request", to=s.owner_email, ref=num, subject=f"New quote request: {num}",
                  body=f"{name} asked for {names} {via}. Review the request and send a quote.", cta="Open in dashboard", cta_url=dash,
                  rows=order_rows(items))
    elif order["status"] == "Needs review":
        if settings_store.alert_on("needs_review"):
            queue(conn, kind="Owner: order needs review", to=s.owner_email, ref=num, subject=f"Order needs review: {num}",
                  body=f"Fin flagged this order for review: {order['review_reason'][0].lower() + order['review_reason'][1:]}",
                  cta="Open in dashboard", cta_url=dash, rows=order_rows(items))
    elif settings_store.alert_on("new_order"):
        queue(conn, kind="Owner: new order", to=s.owner_email, ref=num, subject=f"New order: {num}",
              body=f"{name} ordered {names} {via}. It is waiting for your review.", cta="Open in dashboard", cta_url=dash, rows=order_rows(items))


def escalation_email(conn: Connection, esc: dict) -> None:
    phone.alert("escalation", f"{esc['customer_name']} needs a person: {esc['reason'].lower()}.")
    if not settings_store.alert_on("escalation"):
        return
    s = get_settings()
    queue(conn, kind="Owner: escalation", to=s.owner_email, ref=esc["ref"], subject=f"Escalation {esc['rule']}: {esc['customer_name']}",
          body=f"{esc['reason']}. {(esc.get('data') or {}).get('short', '')}".strip(), cta="Open escalation",
          cta_url=f"{s.dashboard_url}/escalations?id={esc['ref']}")


def callback_email(conn: Connection, name: str, number: str, when: str, topic: str, ref: str | None = None,
                   was: str | None = None) -> None:
    """Tell the owner about a call back to make; `was` when the caller moved an earlier booking."""
    said = f"{name} moved their call back to {when} (was {was})." if was else f"{name} booked a call back for {when}."
    phone.alert("callback", said)
    if not settings_store.alert_on("callback"):
        return
    s = get_settings()
    queue(conn, kind="Owner: call back needed", to=s.owner_email, ref=ref,
          subject=f"Call back moved: {name}" if was else f"Call back needed: {name}",
          body=said + (f" About: {topic}." if topic else ""), cta="Open in inbox",
          cta_url=s.dashboard_url + "/inbox", rows=[("Phone", number), ("When", when)] + ([("Was", was)] if was else []))


def busy_line_email(conn: Connection, name: str, number: str, said: str) -> None:
    """Fin could not ring back a caller who found every line busy: a person needs to (see services/busy_line.py)."""
    phone.alert("callback", f"{name} rang while every line was busy and Fin could not reach them. Please call {number}.")
    if not settings_store.alert_on("callback"):
        return
    s = get_settings()
    queue(conn, kind="Owner: call back needed", to=s.owner_email, ref=None, subject=f"Call back needed: {name}",
          body=said, cta="Open in inbox", cta_url=s.dashboard_url + "/inbox", rows=[("Phone", number), ("When", "as soon as you can")])


def message_email(conn: Connection, name: str, contact: str, topic: str, body: str) -> None:
    s = get_settings()
    queue(conn, kind="Owner: new message", to=s.owner_email, ref=None, subject=f"New message: {name}",
          body=f"{name} wrote about {topic.lower() or 'something'}: {body}", cta="Open in inbox", cta_url=s.dashboard_url + "/inbox",
          rows=[("Reply to", contact)])


STATUS_MAIL = {
    "Confirmed": ("Your order {num} is confirmed", "Hi {first}, good news: we have confirmed your order and booked it in. Your coordinator is {coord}."),
    "In review": ("Your order {num} is ready for review", "Hi {first}, your project is ready for you to look over. Reply to this email with any changes."),
    "Delivered": ("Your order {num} has been delivered", "Hi {first}, your project is delivered. Thank you for working with DeepWork."),
}


def status_email(conn: Connection, order: dict) -> None:
    """Tell the customer when their order is confirmed, ready for review or delivered."""
    tpl = STATUS_MAIL.get(order["status"])
    if not tpl or not order.get("email"):
        return
    s = get_settings()
    num = order["number"]
    subject = tpl[0].format(num=num)
    body = tpl[1].format(first=first_name(order["customer_name"]), coord=order["coordinator"])
    queue(conn, kind="Customer update", to=order["email"], ref=num, subject=subject, body=body,
          cta="Track your order", cta_url=f"{s.site_url}/track-order?id={num}")


def reply_email(conn: Connection, to: str, name: str, text: str, by: str) -> None:
    """A reply typed in the dashboard inbox."""
    queue(conn, kind="Reply to customer", to=to, ref=None, subject="Re: your message to DeepWork",
          body=text.strip() + ("" if by.split()[0] in text else f"\n{by}, DeepWork"))


def invite_email(conn: Connection, to: str, by: str, link: str, role: str = "Staff") -> None:
    can = ("where the team handles orders, calls and messages" if role != "Viewer"
           else "as a Viewer, so you can see orders, calls and messages without changing them")
    queue(conn, kind="Team invite", to=to, ref=None, subject="You're invited to the DeepWork dashboard",
          body=f"{by} invited you to the DeepWork dashboard, {can}. "
               "Choose a password with the button below. The link works for 7 days.",
          cta="Set your password", cta_url=link)
