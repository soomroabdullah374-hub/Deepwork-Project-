"""Where people get the DeepWork app, and sending the download link to someone who asked the website for it."""
import re

from pydantic import EmailStr, TypeAdapter, ValidationError

from .. import db
from ..config import get_settings
from . import email as mail
from . import mail_account, phone

PER_PERSON = 3      # links to one address or number in a day
TEXTS_A_DAY = 100   # texts cost money, so there is a limit for everyone together too
_email = TypeAdapter(EmailStr)


class CantSend(Exception):
    """Said to the visitor as it is. `code` is the HTTP status."""

    def __init__(self, text: str, code: int = 409):
        super().__init__(text)
        self.code = code


def stores() -> dict:
    """The app's store pages (empty until it is in that store) and the website page that opens or installs it."""
    s = get_settings()
    return {"ios": s.app_store_url, "android": s.play_store_url, "page": mail.app_link(), "scheme": s.app_scheme}


def _sent_today(way: str, to: str | None = None) -> int:
    sql = "SELECT count(*) AS n FROM app_links WHERE way = %s AND created_at > now() - interval '1 day'"
    return db.one_row(sql + (" AND sent_to = %s" if to else ""), (way, to) if to else (way,))["n"]


def prune() -> int:
    """Who asked for the link is only needed for the limits, and the longest looks back one day."""
    return db.run("DELETE FROM app_links WHERE created_at < now() - interval '30 days'")


def send(to: str) -> dict:
    """Send the link by email, or as a text to a phone number."""
    to = to.strip()
    if "@" in to:
        try:
            to = str(_email.validate_python(to)).lower()
        except ValidationError:
            raise CantSend("Enter a phone number with at least 10 digits, or an email address.", 422)
        if not mail.enabled():
            raise CantSend("We can't send emails right now. Scan the QR code with your phone instead.", 503)
        if not mail_account.type_on("applink"):
            raise CantSend("We don't send the link by email. Scan the QR code with your phone instead.")
        if _sent_today("email", to) >= PER_PERSON:
            raise CantSend("The link is already in that inbox. Check the spam folder too.")
        with db.tx() as c:
            c.execute("INSERT INTO app_links (sent_to, way) VALUES (%s, 'email')", (to,))
            mail.app_link_email(c, to)
        return {"ok": True, "way": "email", "to": to}
    if len(re.sub(r"\D", "", to)) < 10:
        raise CantSend("Enter a phone number with at least 10 digits, or an email address.", 422)
    number = phone.to_e164(to)
    if not phone.sms_enabled():
        raise CantSend("We can't text links yet. Type your email address instead, or scan the QR code.", 503)
    if not number:
        raise CantSend("That phone number does not look right. Add the country code, like +92.", 422)
    if _sent_today("text", number) >= PER_PERSON:
        raise CantSend("We already texted the link to that number today.")
    if _sent_today("text") >= TEXTS_A_DAY:
        raise CantSend("We can't text more links today. Type your email address instead, or scan the QR code.", 503)
    db.run("INSERT INTO app_links (sent_to, way) VALUES (%s, 'text')", (number,))
    if not phone.send_sms(number, f"DeepWork: here is the app, free to install: {mail.app_link()}"):
        raise CantSend("The text could not be sent. Type your email address instead, or scan the QR code.", 502)
    return {"ok": True, "way": "text", "to": to}
