"""Someone asks the studio to delete what it keeps about them. The website's Privacy page says they can.

    python -m scripts.forget person@example.com              shows what there is
    python -m scripts.forget person@example.com --delete     deletes it

A phone number works too ("0300 1234567"), for people who called or left only a number. Deleted are their account in the
app, their messages, call backs, chats, what was said in their calls, and the saved emails. Orders and the emails about
them stay, because they are the studio's records; they are listed, so a person can decide about those.
"""
import argparse
import sys

from app import db
from app.services import privacy
from app.timefmt import local

NAMES = {"app_users": "Account in the app", "inbox_messages": "Message", "callbacks": "Call back", "busy_callbacks": "Missed call", "chat_sessions": "Website chat",
         "calls": "Phone call", "escalations": "Hand-over to the team", "email_log": "Saved email", "app_links": "App link", "app_codes": "Sign-in code"}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("who", help="an email address or a phone number")
    ap.add_argument("--delete", action="store_true", help="delete it; without this, it is only listed")
    a = ap.parse_args(argv)
    try:
        found = privacy.forget(a.who) if a.delete else privacy.find(a.who)
    except (ValueError, RuntimeError) as e:
        print(e)
        return 1
    n = 0
    for table, name in NAMES.items():
        for r in found[table]:
            n += 1
            at = r.get("created_at") or r.get("started_at")
            print(f"{name}: {(r.get('name') or r.get('caller_name') or r.get('customer_name') or r.get('subject') or r.get('sent_to') or r.get('email') or '')}"
                  f" ({local(at):%d %B %Y})")
    if found["orders"]:
        print("Orders that stay with the studio: " + ", ".join(r["number"] for r in found["orders"]))
    print(f"Nothing is kept about {a.who}." if not n else f"Deleted: {n}." if a.delete else f"Found: {n}. Run it again with --delete to delete them.")
    return 0


if __name__ == "__main__":
    try:
        code = main()
    finally:
        db.close_pool()
    sys.exit(code)
