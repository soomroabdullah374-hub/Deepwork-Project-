"""Notifications on the customer's phone, through Expo's push service (it passes them to Apple and Google).

A notification is written in the same transaction as the change it tells about, and sent right after: nobody hears of
something that was not saved. A phone that no longer has the app is forgotten as soon as Expo says so.
"""
import logging
import re
import threading
from datetime import timedelta

import httpx

from .. import db
from ..config import get_settings
from ..timefmt import now

log = logging.getLogger("deepwork.push")

API = "https://exp.host/--/api/v2/push"
AT_ONCE = 100           # messages in one request
RECEIPTS_AT_ONCE = 300
TRIES = 5
TOKEN = re.compile(r"(?:ExponentPushToken|ExpoPushToken)\[[^\[\]\s]{8,200}\]")

# kind -> (Android channel, sound, how long it is still worth showing). The app makes these channels.
KINDS = {
    "update": ("updates", "default", timedelta(hours=24)),     # an order moved, a note, a payment
    "message": ("messages", "default", timedelta(hours=24)),   # a person answered in the chat
    "reminder": ("messages", "default", timedelta(minutes=15)),
    "call": ("calls", "ring.wav", timedelta(seconds=45)),      # someone from the team is ringing
}


# ---------------------------------------------------------------- phones

def register(user_id: int, token: str, platform: str = "") -> bool:
    """Where to reach this phone. A phone belongs to whoever signed in on it last."""
    if not TOKEN.fullmatch(token):
        return False
    db.run("""INSERT INTO app_push (token, user_id, platform) VALUES (%s, %s, %s)
              ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, platform = EXCLUDED.platform, updated_at = now()""",
           (token, user_id, platform[:20]))
    return True


def forget(token: str, user_id: int | None = None) -> None:
    db.run("DELETE FROM app_push WHERE token = %s AND (%s::bigint IS NULL OR user_id = %s)", (token, user_id, user_id))


def reachable(c, user_id: int | None) -> bool:
    return bool(user_id and c.execute("SELECT 1 AS x FROM app_push WHERE user_id = %s LIMIT 1", (user_id,)).fetchone())


# ---------------------------------------------------------------- writing one

def queue(c, user_id: int | None, kind: str, title: str, body: str, link: str = "") -> bool:
    """Write a notification for all of the person's phones. `link` is the screen it opens, for example /order/DW-2026-0042.
    Order updates are only written while the person wants them. False when there is no phone to send it to."""
    if not reachable(c, user_id):
        return False
    if kind == "update":
        u = c.execute("SELECT settings->>'updates' AS on FROM app_users WHERE id = %s", (user_id,)).fetchone()
        if u["on"] == "false":
            return False
    c.execute("INSERT INTO app_pushes (user_id, kind, title, body, link, good_until) VALUES (%s, %s, %s, %s, %s, %s)",
              (user_id, kind, title[:120], " ".join(body.split())[:240], link, now() + KINDS[kind][2]))
    return True


# ---------------------------------------------------------------- sending

def _post(path: str, body) -> dict | list | None:
    """The `data` part of Expo's answer; None when it could not be reached or refused the request."""
    headers = {"Accept": "application/json"}
    token = get_settings().expo_access_token
    if token:
        headers["Authorization"] = f"Bearer {token}"
    try:
        r = httpx.post(f"{API}/{path}", json=body, headers=headers, timeout=20)
        out = r.json() if r.status_code == 200 else {}
    except (httpx.HTTPError, ValueError) as e:
        log.warning("Expo push could not be reached: %s", e.__class__.__name__)
        return None
    if r.status_code != 200 or out.get("errors"):
        log.warning("Expo push refused a request: %s %s", r.status_code, (out.get("errors") or r.text)[:300])
        return None
    return out.get("data")


def _message(p: dict, token: str) -> dict:
    channel, sound, _ = KINDS[p["kind"]]
    left = max(1, int((p["good_until"] - now()).total_seconds()))
    m = {"to": token, "title": p["title"], "body": p["body"], "sound": sound, "channelId": channel, "priority": "high", "ttl": left,
         "data": {"link": p["link"], "kind": p["kind"]}}
    if p["kind"] in ("call", "reminder"):
        m["interruptionLevel"] = "time-sensitive"
    return m


def send_pending(limit: int = 100) -> int:
    """Send what is waiting. Safe to run from several processes at once."""
    with db.tx() as c:
        rows = c.execute(
            """UPDATE app_pushes SET tries = tries + 1, next_try_at = now() + make_interval(secs => 20 * power(2, tries)::int)
               WHERE id IN (SELECT id FROM app_pushes WHERE sent_at IS NULL AND next_try_at <= now() AND good_until > now() AND tries < %s
                            ORDER BY id LIMIT %s FOR UPDATE SKIP LOCKED) RETURNING *""", (TRIES, limit)).fetchall()
        phones: dict[int, list[str]] = {}
        for t in c.execute("SELECT user_id, token FROM app_push WHERE user_id = ANY(%s)", (list({r["user_id"] for r in rows}),)):
            phones.setdefault(t["user_id"], []).append(t["token"])
    rows.sort(key=lambda r: r["id"])
    out = [(p, token) for p in rows for token in phones.get(p["user_id"], [])]
    sent: dict[int, list] = {p["id"]: [] for p in rows if not phones.get(p["user_id"])}   # nowhere to send it: done
    for i in range(0, len(out), AT_ONCE):
        part = out[i:i + AT_ONCE]
        tickets = _post("send", [_message(p, token) for p, token in part])
        if not isinstance(tickets, list) or len(tickets) != len(part):
            continue   # tried again by the next pass
        for (p, token), t in zip(part, tickets):
            ids = sent.setdefault(p["id"], [])
            if t.get("status") == "ok":
                ids.append([t.get("id"), token])
            else:
                _refused(token, t)
    with db.tx() as c:
        for pid, ids in sent.items():
            c.execute("UPDATE app_pushes SET sent_at = now(), tickets = %s WHERE id = %s", (db.jsonb([x for x in ids if x[0]]), pid))
    return sum(1 for ids in sent.values() if ids)


def _refused(token: str, t: dict) -> None:
    why = (t.get("details") or {}).get("error") or t.get("message") or "unknown"
    if why == "DeviceNotRegistered":
        forget(token)   # the app was removed from that phone, or its notifications were turned off
        log.info("a phone no longer takes notifications; forgotten")
    else:
        log.warning("Expo push: %s", why)


def check_receipts() -> None:
    """A while after sending, ask what Apple and Google said, so phones without the app are forgotten."""
    rows = db.all_rows("""SELECT id, tickets FROM app_pushes WHERE sent_at < now() - interval '15 minutes' AND sent_at > now() - interval '1 day'
                          AND tickets <> '[]'::jsonb ORDER BY id LIMIT 200""")
    token_of = {tid: token for r in rows for tid, token in r["tickets"]}
    ids = list(token_of)
    for i in range(0, len(ids), RECEIPTS_AT_ONCE):
        got = _post("getReceipts", {"ids": ids[i:i + RECEIPTS_AT_ONCE]})
        if not isinstance(got, dict):
            return   # asked again by the next pass
        for tid, r in got.items():
            if r.get("status") == "error" and tid in token_of:
                _refused(token_of[tid], r)
    if rows:
        db.run("UPDATE app_pushes SET tickets = '[]'::jsonb WHERE id = ANY(%s)", ([r["id"] for r in rows],))


def send_soon() -> None:
    """Send what is waiting without holding up the caller."""
    def run():
        try:
            send_pending()
        except Exception:   # the pass every 30 seconds tries again
            log.exception("sending notifications")
    threading.Thread(target=run, daemon=True).start()


def prune() -> None:
    db.run("DELETE FROM app_pushes WHERE created_at < now() - interval '30 days'")
