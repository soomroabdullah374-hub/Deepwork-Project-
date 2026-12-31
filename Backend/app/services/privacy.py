"""What the website's Privacy page (Webapp/app/privacy) promises, on the server's side: the companies that handle
something for the studio as it is set up right now, how long things are kept, and deleting what is kept about a person
who asks for it (scripts/forget.py). People with an account in the app delete it themselves, see app_users.py."""
import re
from urllib.parse import urlsplit

import httpx

from .. import db
from ..config import get_settings
from . import app_users, knowledge, llm, mail_account, phone, visits


def facts() -> dict:
    s = get_settings()
    calls = s.app_calls_enabled
    return {
        "hears": "assemblyai" if calls else "",         # calls in the app: speech to text, ...
        "speaks": "elevenlabs" if calls else "",        # ... text to speech, ...
        "calls": llm.for_calls() if calls else "",      # ... and who writes what Fin says
        "chat": llm.for_chat(),                         # typed chat and the notes after a call
        "phone": s.voice_enabled,                       # a phone number, at Twilio
        "line": "claude" if s.voice_enabled and s.llm_enabled else "",
        "google": s.google_enabled,                     # "Continue with Google" in the app
        "mail": "gmail" if mail_account.connected() else "resend" if s.resend_api_key else "",
        "neon": (urlsplit(s.database_url).hostname or "").endswith(".neon.tech"),
        "days": {"app": app_users.AUDIO_DAYS, "phone": phone.RECORDING_DAYS, "visits": visits.KEEP_DAYS},
    }


# ---------------------------------------------------------------- someone asks to be deleted

ASKED = "They asked us to delete it"


class Person:
    """An email address or a phone number, and whether some text has it."""

    def __init__(self, who: str):
        who = who.strip().lower()
        self.mail = who if "@" in who else ""
        self.number = "" if self.mail else phone.to_e164(who)[-10:]      # "0300 1234567" and "+92 300 1234567" are the same
        if not self.mail and len(self.number) < 10:
            raise ValueError("Give an email address or a whole phone number.")

    def is_in(self, *texts) -> bool:
        t = "\n".join(str(x) for x in texts if x).lower()
        if self.mail:
            return re.search(r"(?<![\w.+-])" + re.escape(self.mail) + r"(?![\w-])", t) is not None
        return any(re.sub(r"\D", "", n)[-10:] == self.number for n in knowledge.PHONE.findall(t))


def find(who: str) -> dict[str, list[dict]]:
    """Everything kept about this person, by table. `orders` and the emails about them are the studio's records."""
    p = Person(who)
    with db.tx() as c:
        def rows(sql: str, *columns: str) -> list[dict]:
            return [r for r in c.execute(sql).fetchall() if p.is_in(*(r[k] for k in columns))]
        calls = rows("SELECT * FROM calls WHERE user_id IS NULL ORDER BY started_at", "caller_phone", "transcript", "facts", "analysis", "draft", "summary")
        refs = {r["ref"] for r in calls}
        passed = [r for r in c.execute("SELECT * FROM escalations ORDER BY created_at").fetchall()
                  if r["call_ref"] in refs or p.is_in(r["phone"], r["data"], r["reason"])]
        refs = {r["ref"] for r in passed}
        out = {
            "app_users": rows("SELECT * FROM app_users", "email") if p.mail else [],
            "inbox_messages": rows("SELECT * FROM inbox_messages ORDER BY created_at", "email", "phone", "contact", "body", "facts", "data"),
            "callbacks": rows("SELECT * FROM callbacks WHERE user_id IS NULL ORDER BY slot_at", "email", "phone", "note"),
            "busy_callbacks": rows("SELECT * FROM busy_callbacks ORDER BY created_at", "phone"),
            "chat_sessions": rows("""SELECT s.id, min(m.created_at) AS created_at, array_agg(m.content) AS said,
                                            coalesce(array_agg(m.content) FILTER (WHERE m.role = 'user'), '{}') AS asked
                                     FROM chat_sessions s JOIN chat_messages m ON m.session_id = s.id WHERE s.user_id IS NULL GROUP BY s.id ORDER BY 2""", "said"),
            "calls": calls,
            "escalations": passed,
            "email_log": [r for r in c.execute("SELECT * FROM email_log WHERE coalesce(ref, '') !~ '^DW-' ORDER BY created_at").fetchall()
                          if r["ref"] in refs or p.is_in(r["to_email"], r["subject"], r["body"], r["html"])],
            "app_links": rows("SELECT * FROM app_links ORDER BY created_at", "sent_to"),
            "app_codes": rows("SELECT * FROM app_codes", "email"),
            "orders": rows("SELECT * FROM orders ORDER BY created_at", "email", "phone"),
        }
    return out


def forget(who: str) -> dict[str, list[dict]]:
    """Delete it, and return what there was. A call and a hand-over stay as an empty line, because the dashboard counts
    them. Recordings go first: if Twilio can't be reached, nothing is deleted and this can be tried again."""
    found = find(who)
    for r in found["calls"]:
        rec = (r["analysis"].get("recording") or {}).get("url", "")
        try:
            gone = not rec.startswith("https://api.twilio.com/") or phone.delete_recording(rec)
        except httpx.HTTPError:
            gone = False
        if not gone:
            raise RuntimeError("A recording could not be deleted at Twilio, so nothing else was deleted. Please try again later.")
    for user in found["app_users"]:
        app_users.delete_account(user)
    with db.tx() as c:
        app_users.wipe_calls(c, [r["ref"] for r in found["calls"]], ASKED)
        app_users.wipe_handovers(c, [r["ref"] for r in found["escalations"]], ASKED)
        knowledge.forget_questions(c, [q for r in found["chat_sessions"] for q in r["asked"]])
        for table in ("inbox_messages", "callbacks", "busy_callbacks", "chat_sessions", "email_log", "app_links", "app_codes"):
            c.execute(f"DELETE FROM {table} WHERE id = ANY(%s)", ([r["id"] for r in found[table]],))
    return found
