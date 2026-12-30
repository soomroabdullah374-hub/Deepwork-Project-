"""The Google account DeepWork sends email from (dashboard: Settings > Email sending).

The owner enters a Gmail address and an app password; the setup screen tests them step by step (test), and only a
combination that passed the test can be saved (save). The password is stored encrypted with a key made from
SECRET_KEY and never leaves the server again.

Gmail allows a normal account about 500 emails in 24 hours. Past WARN_AT the dashboard warns the team, and emails to
the team wait so that customers' emails still go out (see email.send_pending).
"""
import base64
import hashlib
import hmac
import logging
import re
import smtplib
import socket
import ssl
import time
from email.message import EmailMessage
from email.policy import SMTP
from email.utils import formataddr, formatdate, make_msgid

from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from psycopg import Connection

from .. import db
from ..config import get_settings
from ..timefmt import now
from . import email_types, settings_store

log = logging.getLogger("deepwork.email")

KEY = "mail"                       # the row in app_settings
LIMIT, WARN_AT = 500, 400          # emails in 24 hours on a normal Gmail account
PORTS = {587: "STARTTLS", 465: "SSL"}
TIMEOUT = 15
PROOF_SECONDS = 3600               # a passed test can be saved for an hour
ADDRESS = re.compile(r"[^\s@<>,;\"]+@[^\s@<>,;\"]+\.[^\s@<>,;\"]+")
STEPS = 5                          # reach the server, secure it, sign in, hand the email over, accepted


# ---------------------------------------------------------------- the saved account

def _box() -> Fernet:
    raw = HKDF(algorithm=hashes.SHA256(), length=32, salt=None, info=b"deepwork email app password").derive(get_settings().secret_key.encode())
    return Fernet(base64.urlsafe_b64encode(raw))


def saved(conn: Connection | None = None) -> dict:
    """What the owner set up (the password still encrypted), or {}."""
    return settings_store.get(KEY, conn)


def connected(conn: Connection | None = None) -> bool:
    a = saved(conn)
    return bool(a.get("address") and a.get("password"))


def account(conn: Connection | None = None) -> dict | None:
    """The account with its password, ready to sign in. None when nothing is set up, or when the password can't be
    read because SECRET_KEY changed; the setup screen then asks for the app password again."""
    a = saved(conn)
    if not (a.get("address") and a.get("password")):
        return None
    try:
        pw = _box().decrypt(a["password"].encode()).decode()
    except InvalidToken:
        log.error("The saved app password can't be read: SECRET_KEY changed. Enter it again in Settings > Email sending.")
        return None
    return {"address": a["address"], "password": pw, "port": int(a.get("port") or 587), "from_name": a.get("from_name") or "DeepWork",
            "reply_to": a.get("reply_to") or a["address"]}


def types(conn: Connection | None = None) -> dict[str, bool]:
    """Which emails are on."""
    chosen = saved(conn).get("types") or {}
    return {k: bool(chosen.get(k, on)) for k, on in email_types.DEFAULTS.items()}


def type_on(key: str, conn: Connection | None = None) -> bool:
    return types(conn).get(key, True)


def clean_password(pw: str) -> str:
    """Google shows the 16 letters in groups of four; the spaces are not part of the password."""
    return re.sub(r"\s+", "", pw or "").lower()


def proof(address: str, password: str, port: int, until: int) -> str:
    """Shows that this server tested exactly this address, password and port."""
    text = f"mail-test\n{address.lower()}\n{password}\n{port}\n{until}"
    return f"{until}." + hmac.new(get_settings().secret_key.encode(), text.encode(), hashlib.sha256).hexdigest()


def proven(token: str, address: str, password: str, port: int) -> bool:
    until = (token or "").split(".", 1)[0]
    if not until.isdigit() or int(until) < time.time():
        return False
    return hmac.compare_digest(token, proof(address, password, port, int(until)))


def save(*, address: str, password: str, port: int, from_name: str, reply_to: str, on: dict[str, bool], by: str) -> None:
    with db.tx() as c:
        old = saved(c)
        new = {"address": address, "password": _box().encrypt(password.encode()).decode(), "port": port, "from_name": from_name,
               "reply_to": reply_to, "types": {k: bool(on.get(k, d)) for k, d in email_types.DEFAULTS.items()},
               "at": now().isoformat(), "by": by, "problem": ""}
        for k in ("daily",):   # which day's summary went out last
            if old.get(k):
                new[k] = old[k]
        settings_store.put(KEY, new, by, c)
        # emails that waited for an account, or failed because of the old one, go out now
        c.execute("UPDATE email_log SET next_attempt_at = now() WHERE status IN ('Queued', 'Retrying') AND NOT demo")


def save_types(on: dict[str, bool], by: str) -> None:
    with db.tx() as c:
        a = saved(c)
        a["types"] = {k: bool(on.get(k, d)) for k, d in email_types.DEFAULTS.items()}
        settings_store.put(KEY, a, by, c)


def remove(by: str) -> None:
    """Stop sending and forget the password. The choice of emails goes back to the start, as on the setup screen."""
    settings_store.put(KEY, {}, by)


def note_problem(text: str) -> None:
    """Google refused the account (the password was turned off, for example): the dashboard says so."""
    with db.tx() as c:
        a = saved(c)
        if a.get("address") and a.get("problem", "") != text:
            a["problem"], a["problem_at"] = text, now().isoformat()
            settings_store.put(KEY, a, "Email", c)


# ---------------------------------------------------------------- how much was sent

def sent_24h(conn: Connection | None = None) -> int:
    """Emails sent from the Google account in the last 24 hours, which is how Gmail counts its limit."""
    sql = "SELECT count(*) AS n FROM email_log WHERE provider = 'gmail' AND sent_at > now() - interval '24 hours'"
    return (conn.execute(sql).fetchone() if conn else db.one_row(sql))["n"]


def delivered_share() -> str:
    """Emails of the last 30 days that were not refused, as the Settings screen shows it ("99.2%")."""
    r = db.one_row("""SELECT count(*) AS n, count(*) FILTER (WHERE status = 'Bounced') AS bad FROM email_log
                      WHERE status IN ('Sent', 'Delivered', 'Bounced') AND created_at > now() - interval '30 days'""")
    if not r["n"]:
        return "–"
    pct = 100 * (r["n"] - r["bad"]) / r["n"]
    return "100%" if pct == 100 else f"{pct:.1f}%"


def view() -> dict:
    """What the dashboard shows about the account. Never the password."""
    a = saved()
    s = get_settings()
    on = types()
    is_on = connected()
    problem = a.get("problem") or ""
    if is_on and not problem and account() is None:
        problem = "The saved app password can no longer be read. Enter it again."
    return {"connected": is_on, "address": a.get("address") or "", "from_name": a.get("from_name") or "DeepWork",
            "reply_to": a.get("reply_to") or s.contact_email, "port": int(a.get("port") or 587), "types": on,
            "on": sum(on.values()), "count": len(on), "sent": sent_24h(), "limit": LIMIT, "warn": WARN_AT,
            "delivered": delivered_share(), "problem": problem, "other": "Resend" if s.resend_api_key and not is_on else ""}


# ---------------------------------------------------------------- talking to Gmail

def _context() -> ssl.SSLContext:
    return ssl.create_default_context()


def _port(port: int) -> int:
    return port


class MailError(Exception):
    """A step that failed: what Google (or the network) said, and what to try."""

    def __init__(self, step: int, said: str, hint: str, code: int = 0):
        super().__init__(said)
        self.step, self.said, self.hint, self.code = step, said, hint, code


HINT_SIGN_IN = ("Check that 2-Step Verification is on, that you copied the newest app password, and that the address above is "
                "the account you made it in.")
HINT_NETWORK = ("The server could not get through to Gmail. Many hosts close the email ports 587 and 465 on free plans: check "
                "your host's settings, or try the other port under Server settings.")
HINT_TO = "Check the address the test goes to, then try again."
HINT_LIMIT = "Gmail limits how many emails an account sends in a day. Wait a few hours, then try again."


def _words(e: smtplib.SMTPResponseException) -> str:
    """Google's answer in one line: "535 Username and password not accepted"."""
    raw = e.smtp_error.decode("utf-8", "replace") if isinstance(e.smtp_error, bytes) else str(e.smtp_error)
    text = " ".join(re.sub(r"(?m)^\d\.\d+\.\d+\s*", "", raw).split())
    text = re.split(r"(?<=[a-z])\. |\s*For more information|\s*https?://|\s*Learn more", text)[0]
    return f"{e.smtp_code} {text}".strip()[:200]


def _refused(step: int, e: smtplib.SMTPResponseException) -> MailError:
    said = _words(e)
    limit = "5.4.5" in str(e.smtp_error) or "limit" in said.lower()
    hint = HINT_LIMIT if limit else HINT_SIGN_IN if step == 2 else HINT_TO
    return MailError(step, "Google said: " + said, hint, e.smtp_code)


def _network(step: int, e: Exception) -> MailError:
    host = get_settings().smtp_host
    what = {0: f"Could not reach {host}", 1: "Could not secure the connection"}.get(step, "The connection to Gmail broke off")
    why = "it took too long" if isinstance(e, TimeoutError) else (getattr(e, "strerror", None) or type(e).__name__)
    return MailError(step, f"{what}: {why}", HINT_NETWORK)


WIRE = SMTP.clone(cte_type="7bit")   # line endings and encodings every mail server takes


def make_message(acc: dict, to: str, subject: str, text: str, html: str) -> EmailMessage:
    m = EmailMessage(policy=WIRE)
    m["From"] = formataddr((acc["from_name"], acc["address"]))
    m["To"] = to
    m["Subject"] = " ".join(subject.split())
    if acc["reply_to"] and acc["reply_to"].lower() != acc["address"].lower():
        m["Reply-To"] = acc["reply_to"]
    m["Date"] = formatdate(localtime=False)
    m["Message-ID"] = make_msgid(domain=acc["address"].rsplit("@", 1)[-1])
    m.set_content(text)
    m.add_alternative(html, subtype="html")
    return m


def _open(acc: dict) -> smtplib.SMTP:
    """A signed-in connection."""
    host, port = get_settings().smtp_host, acc["port"]
    if port == 465:
        smtp = smtplib.SMTP_SSL(host, _port(port), timeout=TIMEOUT, context=_context())
    else:
        smtp = smtplib.SMTP(host, _port(port), timeout=TIMEOUT)
        smtp.starttls(context=_context())
    smtp.login(acc["address"], acc["password"])
    return smtp


def test(acc: dict, to: str, subject: str, text: str, html: str):
    """Send one test email and report each step as it happens: {"step": 0..4, "ok": True, "ms": 132}, then
    {"done": True}, or {"step": n, "ok": False, "said": ..., "hint": ...} where it stopped."""
    host, port = get_settings().smtp_host, acc["port"]
    smtp: smtplib.SMTP | None = None
    step, t = 0, time.monotonic()

    def lap() -> dict:
        nonlocal t, step
        ms = max(1, round((time.monotonic() - t) * 1000))
        t = time.monotonic()
        out = {"step": step, "ok": True, "ms": ms}
        step += 1
        return out

    try:
        if port == 465:
            socket.create_connection((host, _port(port)), TIMEOUT).close()
            yield lap()
            smtp = smtplib.SMTP_SSL(host, _port(port), timeout=TIMEOUT, context=_context())
            smtp.ehlo()
        else:
            smtp = smtplib.SMTP(host, _port(port), timeout=TIMEOUT)
            yield lap()
            smtp.starttls(context=_context())
            smtp.ehlo()
        tls = getattr(smtp.sock, "version", lambda: None)() or ""   # "TLSv1.3"
        yield lap() | {"tls": tls.replace("TLSv", "TLS ")}
        smtp.login(acc["address"], acc["password"])
        yield lap()
        m = make_message(acc, to, subject, text, html)
        code, said = smtp.mail(acc["address"])
        if code != 250:
            raise smtplib.SMTPResponseException(code, said)
        code, said = smtp.rcpt(to)
        if code not in (250, 251):
            raise smtplib.SMTPResponseException(code, said)
        yield lap()
        code, said = smtp.data(m.as_bytes())
        if code != 250:
            raise smtplib.SMTPResponseException(code, said)
        yield lap() | {"id": m["Message-ID"]}
        yield {"done": True, "proof": proof(acc["address"], acc["password"], port, int(time.time()) + PROOF_SECONDS)}
    except smtplib.SMTPResponseException as e:
        err = _refused(step, e)
        yield {"step": err.step, "ok": False, "said": err.said, "hint": err.hint}
    except (OSError, smtplib.SMTPException) as e:   # refused, timed out, no such host, bad certificate, cut off
        err = _network(step, e)
        log.warning("email test stopped at step %s: %s", step, err.said)
        yield {"step": err.step, "ok": False, "said": err.said, "hint": err.hint}
    finally:
        _close(smtp)


def _close(smtp: smtplib.SMTP | None) -> None:
    if smtp is None:
        return
    try:
        smtp.quit()
    except (OSError, smtplib.SMTPException):
        smtp.close()


class Outbox:
    """One signed-in connection for a batch of emails."""

    def __init__(self, acc: dict):
        self.acc, self.smtp = acc, None

    def __enter__(self):
        return self

    def __exit__(self, *_):
        _close(self.smtp)

    def send(self, to: str, subject: str, html: str, text: str) -> tuple[str, str | None, str | None]:
        """(status, message id, error) like the other sender in email.py. "Stop" means the account itself was refused
        or has reached its limit, so the rest of the batch has to wait too."""
        step = 2
        try:
            if self.smtp is None:
                self.smtp = _open(self.acc)
            step = 3
            m = make_message(self.acc, to, subject, text, html)
            self.smtp.send_message(m, from_addr=self.acc["address"], to_addrs=[to])
            return "Sent", m["Message-ID"], None
        except smtplib.SMTPAuthenticationError as e:
            return "Stop", None, "Google said: " + _words(e)
        except smtplib.SMTPRecipientsRefused as e:
            code, said = next(iter(e.recipients.values()), (0, b""))
            words = _words(smtplib.SMTPResponseException(code, said))
            return ("Bounced" if 500 <= code < 600 else "Retrying"), None, words
        except smtplib.SMTPResponseException as e:
            words = _words(e)
            if _refused(step, e).hint == HINT_LIMIT:
                return "Stop", None, "Google said: " + words
            if step == 3 and 550 <= e.smtp_code < 560:   # the message itself was refused: sending it again won't help
                return "Bounced", None, words
            return "Retrying", None, words
        except (OSError, smtplib.SMTPException) as e:
            _close(self.smtp)
            self.smtp = None   # sign in again for the next one
            return "Retrying", None, _network(step, e).said
