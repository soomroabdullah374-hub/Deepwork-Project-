"""The person's own part of the phone app: their name and settings, a copy of their data, and deleting it."""
import logging

from .. import db
from ..timefmt import now
from . import orders

log = logging.getLogger("deepwork.app_users")

# lang: what Fin speaks first; speed: 0 slower, 1 normal, 2 faster; captions: read along in calls; recordings: keep the
# sound of calls for 30 days; updates: a notification when an order moves; news: offers, at most once a month
DEFAULTS = {"lang": "en", "speed": 1, "captions": True, "recordings": True, "updates": True, "news": False}
AUDIO_DAYS = 30


def settings_of(user: dict) -> dict:
    return DEFAULTS | {k: v for k, v in (user.get("settings") or {}).items() if k in DEFAULTS}


def first_name(user: dict) -> str:
    return (user.get("name") or "").split(" ")[0]


def me(user: dict) -> dict:
    """The account as the app shows it. `recordings_kept` is how many call recordings there are to delete."""
    n = db.one_row("SELECT count(*) AS n FROM call_audio a JOIN calls c ON c.ref = a.call_ref WHERE c.user_id = %s", (user["id"],))["n"]
    return {"name": user["name"], "email": user["email"], "business": user["business"], "phone": user["phone"],
            "google": bool(user["google_sub"]), "settings": settings_of(user), "recordings_kept": n}


def update(user: dict, *, name: str | None = None, business: str | None = None, phone: str | None = None, settings: dict | None = None) -> dict:
    sets, vals = [], []
    for col, v, most in (("name", name, 80), ("business", business, 120), ("phone", phone, 40)):
        if v is not None:
            sets.append(f"{col} = %s")
            vals.append(" ".join(v.split())[:most])
    if settings:
        sets.append("settings = settings || %s")
        vals.append(db.jsonb({k: v for k, v in settings.items() if k in DEFAULTS and v is not None}))
    if sets:
        user = db.one_row(f"UPDATE app_users SET {', '.join(sets)} WHERE id = %s RETURNING *", (*vals, user["id"]))
    return me(user)


# ---------------------------------------------------------------- recordings

def delete_recordings(user: dict) -> int:
    """Delete the sound of all their calls. The written summaries and the orders stay."""
    with db.tx() as c:
        n = c.execute("DELETE FROM call_audio WHERE call_ref IN (SELECT ref FROM calls WHERE user_id = %s)", (user["id"],)).rowcount
        c.execute("UPDATE calls SET analysis = analysis - 'recording' WHERE user_id = %s AND channel = 'app'", (user["id"],))
    return n


def prune_audio() -> int:
    """"Kept 30 days so a person can check answers": older recordings are deleted."""
    with db.tx() as c:
        gone = [r["call_ref"] for r in c.execute("DELETE FROM call_audio WHERE created_at < now() - make_interval(days => %s) RETURNING call_ref",
                                                 (AUDIO_DAYS,)).fetchall()]
        if gone:
            c.execute("UPDATE calls SET analysis = analysis - 'recording' WHERE ref = ANY(%s)", (gone,))
    return len(gone)


# ---------------------------------------------------------------- a copy of their data

def export(user: dict) -> dict:
    """"Download my data": everything kept about this person, in words they can read."""
    uid = user["id"]
    with db.tx() as c:
        rows = c.execute("SELECT * FROM orders WHERE user_id = %s ORDER BY created_at", (uid,)).fetchall()
        items = orders.items_for(c, [r["id"] for r in rows])
        notes: dict[int, list] = {r["id"]: [] for r in rows}
        for e in c.execute("""SELECT order_id, text, actor, created_at FROM order_events WHERE order_id = ANY(%s) ORDER BY created_at, id""",
                           ([r["id"] for r in rows],)):
            notes[e["order_id"]].append({"when": e["created_at"], "what": e["text"], "who": e["actor"]})
        calls = c.execute("""SELECT ref, started_at, duration_sec, title, summary, transcript, rating, order_number, channel,
                                    EXISTS (SELECT 1 FROM call_audio a WHERE a.call_ref = calls.ref) AS recording
                             FROM calls WHERE user_id = %s ORDER BY started_at""", (uid,)).fetchall()
        backs = c.execute("SELECT slot_at, topic, note, way, phone, status, created_at FROM callbacks WHERE user_id = %s ORDER BY slot_at", (uid,)).fetchall()
        chat = c.execute("""SELECT m.role, m.content, m.extra, m.created_at FROM chat_messages m JOIN chat_sessions s ON s.id = m.session_id
                            WHERE s.user_id = %s ORDER BY m.id""", (uid,)).fetchall()
        phones = c.execute("SELECT device, created_at, last_used_at FROM app_sessions WHERE user_id = %s ORDER BY created_at", (uid,)).fetchall()
    said = {"a": "Fin", "u": "You", "p": "The team"}
    s = settings_of(user)
    return {
        "made_on": now(),
        "account": {"name": user["name"], "email": user["email"], "business": user["business"], "phone": user["phone"],
                    "sign_in": "With Google" if user["google_sub"] else "With a code by email", "since": user["created_at"]},
        "settings": {"language": "Urdu" if s["lang"] == "ur" else "English", "how_fast_fin_speaks": ("Slower", "Normal", "Faster")[s["speed"]], "captions_in_calls": s["captions"],
                     "keep_call_recordings": s["recordings"], "order_updates": s["updates"], "offers_and_news": s["news"]},
        "orders": [{"number": r["number"], "status": r["status"], "placed": r["created_at"], "due": r["due_date"], "came_through": r["source"],
                    "services": [{"name": i["name"], "price": orders.money(i["price_cents"])} for i in items[r["id"]]],
                    "what_you_told_us": r["brief"] or {}, "history": notes[r["id"]]} for r in rows],
        "calls": [{"reference": r["ref"], "when": r["started_at"], "seconds": r["duration_sec"], "title": r["title"], "summary": r["summary"],
                   "your_rating": r["rating"], "order": r["order_number"], "recording_kept": r["recording"],
                   "what_was_said": [{"at": t[0], "who": said[t[1]], "text": t[2]} for t in (r["transcript"] or []) if len(t) > 2 and t[1] in said]}
                  for r in calls],
        "call_backs": [{"for": r["slot_at"], "about": r["topic"], "note": r["note"], "how": "in the app" if r["way"] == "app" else r["phone"],
                        "status": r["status"], "booked": r["created_at"]} for r in backs],
        "chat": [{"when": r["created_at"], "who": "You" if r["role"] == "user" else (r["extra"] or {}).get("by") or "Fin", "text": r["content"]} for r in chat],
        "phones": [{"phone": r["device"] or "A phone", "signed_in": r["created_at"], "last_used": r["last_used_at"]} for r in phones],
    }


# ---------------------------------------------------------------- closing the account

def delete_account(user: dict) -> None:
    """Delete the account, its chats, call recordings and what was said in its calls. Orders stay with the studio, which
    has to keep its sales records, but no longer belong to an account."""
    uid = user["id"]
    with db.tx() as c:
        c.execute("DELETE FROM call_audio WHERE call_ref IN (SELECT ref FROM calls WHERE user_id = %s)", (uid,))
        c.execute("""UPDATE calls SET caller_name = NULL, caller_phone = 'Deleted account', transcript = '[]'::jsonb, facts = '[]'::jsonb,
                            draft = '{}'::jsonb, summary = 'The caller deleted their account, so what was said is gone.', analysis = analysis - 'recording' - 'agreed'
                     WHERE user_id = %s""", (uid,))
        for b in c.execute("UPDATE callbacks SET status = 'cancelled' WHERE user_id = %s AND status = 'booked' AND slot_at > now() RETURNING inbox_id", (uid,)).fetchall():
            if b["inbox_id"]:   # nobody should ring someone who has left
                c.execute("""UPDATE inbox_messages SET status = 'done', handled_at = now(), handled_by = 'The app',
                                    data = data || '{"how": "Cancelled: they deleted their account"}'::jsonb WHERE id = %s""", (b["inbox_id"],))
        c.execute("DELETE FROM app_codes WHERE email = %s", (user["email"],))
        c.execute("DELETE FROM app_users WHERE id = %s", (uid,))   # sessions, chats and push tokens go with it
    log.info("app account %s deleted at the person's request", uid)
