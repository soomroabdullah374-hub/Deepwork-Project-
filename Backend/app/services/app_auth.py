"""Signing in to the phone app: a six-digit code by email, or Google. No password and no phone number.

A phone that is signed in keeps a random token. The database only has the token's hash, so reading the table does not
let anyone sign in. The same goes for the codes and for the Google sign-in in progress.
"""
import base64
import hashlib
import hmac
import json
import logging
import secrets
import time
from datetime import timedelta
from urllib.parse import urlencode, urlsplit

import httpx

from .. import db
from ..config import get_settings
from ..timefmt import now
from . import email as mail

log = logging.getLogger("deepwork.app_auth")

CODE_MINUTES = 10
TRIES = 5            # wrong guesses before a code stops working
CODES_AN_HOUR = 5    # codes sent to one address in an hour
CODES_A_DAY = 250    # for everyone together: a Gmail account sends 500 emails a day, and customers need the rest
IDLE_DAYS = 180      # a phone that has not opened the app for this long signs in again

GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"
GOOGLE_ISS = {"https://accounts.google.com", "accounts.google.com"}
GOOGLE_MINUTES = 10


class AuthError(Exception):
    """Said to the person as it is. `code` is the HTTP status."""

    def __init__(self, text: str, code: int = 400):
        super().__init__(text)
        self.code = code


def _sha(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def _code_hash(email: str, code: str) -> str:
    """Six digits are quick to try out, so the hash also needs this server's secret."""
    return hmac.new(get_settings().secret_key.encode(), f"app-code:{email}:{code}".encode(), hashlib.sha256).hexdigest()


# ---------------------------------------------------------------- the code by email

def send_code(email: str) -> dict:
    """Email a new code. Earlier codes for that address stop working."""
    email = email.strip().lower()
    s = get_settings()
    if not mail.enabled() and not s.local:
        raise AuthError("We can't send emails right now. " + ("Continue with Google instead." if s.google_enabled else "Try again a little later."), 503)
    with db.tx() as c:
        # one address at a time, so quick taps on "Send" are counted properly
        c.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", ("app-code:" + email,))
        n = c.execute("SELECT count(*) AS n FROM app_codes WHERE email = %s AND created_at > now() - interval '1 hour'", (email,)).fetchone()["n"]
        if n >= CODES_AN_HOUR:
            raise AuthError("We sent you a few codes already. Use the newest one, or try again in an hour.", 409)
        if c.execute("SELECT count(*) AS n FROM app_codes WHERE created_at > now() - interval '1 day'").fetchone()["n"] >= CODES_A_DAY:
            log.error("More than %s sign-in codes in a day: no more are sent until tomorrow", CODES_A_DAY)
            raise AuthError("We can't send more codes today. " + ("Continue with Google instead." if s.google_enabled else "Try again tomorrow."), 503)
        code = f"{secrets.randbelow(1_000_000):06d}"
        c.execute("UPDATE app_codes SET used = true WHERE email = %s AND NOT used", (email,))
        row = c.execute("INSERT INTO app_codes (email, code_hash, expires_at) VALUES (%s, %s, %s) RETURNING id",
                        (email, _code_hash(email, code), now() + timedelta(minutes=CODE_MINUTES))).fetchone()
    if not mail.enabled():
        # only on a developer's machine: the code is never part of an answer, it is in this server's own log
        log.warning("No email account is connected. The sign-in code for %s is %s", email, code)
    elif not mail.send_code(email, code):
        db.run("DELETE FROM app_codes WHERE id = %s", (row["id"],))
        raise AuthError("The code could not be sent. Check the email address and try again.", 502)
    return {"ok": True, "email": email, "minutes": CODE_MINUTES}


def check_code(email: str, code: str, name: str = "", device: str = "") -> dict:
    """The code from the email: signs this phone in, making the account the first time."""
    email, code = email.strip().lower(), "".join(ch for ch in code if ch.isdigit())
    wrong = None
    with db.tx() as c:
        row = c.execute("""SELECT id, code_hash, tries FROM app_codes WHERE email = %s AND NOT used AND expires_at > now()
                           ORDER BY id DESC LIMIT 1 FOR UPDATE""", (email,)).fetchone()
        if not row:
            wrong = AuthError("That code has expired. Ask for a new one.", 410)
        elif not hmac.compare_digest(row["code_hash"], _code_hash(email, code)):
            left = TRIES - row["tries"] - 1
            c.execute("UPDATE app_codes SET tries = tries + 1, used = %s WHERE id = %s", (left <= 0, row["id"]))
            wrong = (AuthError("That is not the code we sent. Check the newest email from us.", 422) if left > 0 else
                     AuthError("That was the wrong code too many times. Ask for a new one.", 410))
        else:
            c.execute("UPDATE app_codes SET used = true WHERE id = %s", (row["id"],))
            out = _session(c, _named(c, _account(c, email), name), device)
    if wrong:   # raised after the transaction, so the wrong guess is counted
        raise wrong
    return out


# ---------------------------------------------------------------- accounts and phones

def _named(c, user: dict, typed: str) -> dict:
    """What they typed under "What should Fin call you?" is their name, unless it is the first name we have already."""
    typed = " ".join(typed.split())[:80]
    if not typed or (user["name"] or " ").split(" ")[0].lower() == typed.lower():
        return user
    return c.execute("UPDATE app_users SET name = %s WHERE id = %s RETURNING *", (typed, user["id"])).fetchone()


def _account(c, email: str, name: str = "", google_sub: str | None = None) -> dict:
    """The account for an address the person has just proven is theirs, made the first time. Orders they made with
    that address before (on the website, or on the phone) join it. `name` is only used when there is none yet."""
    name = " ".join(name.split())[:80]
    user = None
    if google_sub:
        user = c.execute("SELECT * FROM app_users WHERE google_sub = %s", (google_sub,)).fetchone()
    if not user:
        user = c.execute("""INSERT INTO app_users (email, name, google_sub) VALUES (%s, %s, %s)
                            ON CONFLICT (email) DO UPDATE SET google_sub = coalesce(app_users.google_sub, EXCLUDED.google_sub)
                            RETURNING *""", (email, name, google_sub)).fetchone()
    if name and not user["name"]:
        user = c.execute("UPDATE app_users SET name = %s WHERE id = %s RETURNING *", (name, user["id"])).fetchone()
    c.execute("UPDATE orders SET user_id = %s WHERE user_id IS NULL AND lower(email) = %s AND NOT demo", (user["id"], user["email"]))
    if not user["business"] or not user["phone"]:
        # what they told us with an earlier order, so nobody types it twice
        o = c.execute("""SELECT business, phone FROM orders WHERE user_id = %s AND (business <> '' OR phone <> '')
                         ORDER BY created_at DESC LIMIT 1""", (user["id"],)).fetchone()
        if o:
            user = c.execute("""UPDATE app_users SET business = CASE WHEN business = '' THEN %s ELSE business END,
                                       phone = CASE WHEN phone = '' THEN %s ELSE phone END WHERE id = %s RETURNING *""",
                             (o["business"] or "", o["phone"] or "", user["id"])).fetchone()
    return user


def _session(c, user: dict, device: str = "") -> dict:
    token = secrets.token_urlsafe(32)
    c.execute("INSERT INTO app_sessions (user_id, token_hash, device) VALUES (%s, %s, %s)", (user["id"], _sha(token), device.strip()[:80]))
    c.execute("UPDATE app_users SET last_seen_at = now() WHERE id = %s", (user["id"],))
    return {"token": token, "user": user}


def user_for(token: str) -> dict | None:
    """Whose phone this is, or None when it has to sign in again."""
    if not token or len(token) > 200:
        return None
    with db.tx() as c:
        s = c.execute("""SELECT s.id AS session_id, s.last_used_at, u.* FROM app_sessions s JOIN app_users u ON u.id = s.user_id
                         WHERE s.token_hash = %s AND s.last_used_at > now() - %s""", (_sha(token), timedelta(days=IDLE_DAYS))).fetchone()
        if not s:
            return None
        if s["last_used_at"] < now() - timedelta(minutes=30):
            c.execute("UPDATE app_sessions SET last_used_at = now() WHERE id = %s", (s["session_id"],))
            c.execute("UPDATE app_users SET last_seen_at = now() WHERE id = %s", (s["id"],))
    return s


def sign_out(session_id: int) -> None:
    db.run("DELETE FROM app_sessions WHERE id = %s", (session_id,))


# ---------------------------------------------------------------- Google

def callback_url() -> str:
    return get_settings().public_api_url.rstrip("/") + "/api/app/auth/google/callback"


def _own_link(url: str) -> bool:
    """Only the app itself may get the answer: its own link scheme, or one of our web addresses (the app in a browser)."""
    s = get_settings()
    parts = urlsplit(url)
    if parts.scheme == s.app_scheme:
        return True
    return parts.scheme in ("http", "https") and f"{parts.scheme}://{parts.netloc}" in s.cors_origins


def google_start(challenge: str, return_to: str) -> str:
    """The Google page to open. `challenge` is the SHA-256 of a secret the phone keeps: whoever sees the link that
    comes back still can't sign in without that secret."""
    s = get_settings()
    if not s.google_enabled:
        raise AuthError("Google sign-in is not set up yet. Continue with email instead.", 503)
    if not _own_link(return_to):
        raise AuthError("That link can't be used to sign in.", 400)
    state = secrets.token_urlsafe(32)
    with db.tx() as c:
        c.execute("DELETE FROM app_google WHERE created_at < now() - interval '1 day'")
        c.execute("INSERT INTO app_google (state_hash, challenge, return_to) VALUES (%s, %s, %s)", (_sha(state), challenge, return_to))
    return GOOGLE_AUTH + "?" + urlencode({
        "client_id": s.google_client_id, "redirect_uri": callback_url(), "response_type": "code", "scope": "openid email profile",
        "state": state, "nonce": _sha("nonce:" + state), "prompt": "select_account"})


def _with(url: str, **params: str) -> str:
    return url + ("&" if urlsplit(url).query else "?") + urlencode(params)


def _claims(id_token: str, nonce: str) -> dict | None:
    """What Google says about the person. The token comes straight from Google's own address over TLS, so its
    signature needs no second check (OpenID Connect Core 3.1.3.7); who it is for, and when, still do."""
    try:
        part = id_token.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
    except (IndexError, ValueError):
        return None
    if claims.get("iss") not in GOOGLE_ISS or claims.get("aud") != get_settings().google_client_id:
        return None
    if claims.get("exp", 0) < time.time() or claims.get("nonce") != nonce:
        return None
    if not claims.get("sub") or not claims.get("email") or claims.get("email_verified") not in (True, "true"):
        return None
    return claims


def google_callback(state: str, code: str, error: str = "") -> str:
    """Google sends the browser here. Returns the app link to go back to, with a code for google_finish."""
    s = get_settings()
    row = db.one_row("SELECT * FROM app_google WHERE state_hash = %s AND code_hash IS NULL AND created_at > now() - %s",
                     (_sha(state), timedelta(minutes=GOOGLE_MINUTES))) if state else None
    if not row:
        raise AuthError("This sign-in has expired. Go back to the app and try again.", 410)
    back = row["return_to"]
    if error or not code:
        db.run("DELETE FROM app_google WHERE state_hash = %s", (row["state_hash"],))
        return _with(back, error="cancelled" if error == "access_denied" else "google")
    try:
        r = httpx.post(GOOGLE_TOKEN, timeout=20, data={
            "code": code, "client_id": s.google_client_id, "client_secret": s.google_client_secret,
            "redirect_uri": callback_url(), "grant_type": "authorization_code"})
        body = r.json() if r.status_code == 200 else {}
        if r.status_code != 200:
            log.error("Google refused the sign-in: %s %s", r.status_code, r.text[:200])
    except (httpx.HTTPError, ValueError) as e:
        log.error("Google could not be reached: %s", e.__class__.__name__)
        body = {}
    claims = _claims(body.get("id_token", ""), _sha("nonce:" + state))
    if not claims:
        db.run("DELETE FROM app_google WHERE state_hash = %s", (row["state_hash"],))
        return _with(back, error="google")
    once = secrets.token_urlsafe(32)
    with db.tx() as c:
        user = _account(c, claims["email"].strip().lower(), claims.get("given_name") or claims.get("name") or "", claims["sub"])
        c.execute("UPDATE app_google SET code_hash = %s, user_id = %s, created_at = now() WHERE state_hash = %s",
                  (_sha(once), user["id"], row["state_hash"]))
    return _with(back, code=once)


def google_finish(code: str, verifier: str, name: str = "", device: str = "") -> dict:
    """The app swaps the code for a session, once, proving it is the phone that started."""
    with db.tx() as c:
        row = c.execute("DELETE FROM app_google WHERE code_hash = %s AND created_at > now() - %s RETURNING *",
                        (_sha(code), timedelta(minutes=GOOGLE_MINUTES))).fetchone()
        if row and hmac.compare_digest(row["challenge"], _sha(verifier)):
            user = c.execute("SELECT * FROM app_users WHERE id = %s", (row["user_id"],)).fetchone()
            return _session(c, _named(c, user, name), device)
    raise AuthError("This sign-in has expired. Try again.", 410)


def prune() -> None:
    """Forget old codes and phones that stopped using the app."""
    with db.tx() as c:
        c.execute("DELETE FROM app_codes WHERE created_at < now() - interval '2 days'")
        c.execute("DELETE FROM app_google WHERE created_at < now() - interval '1 day'")
        c.execute("DELETE FROM app_sessions WHERE last_used_at < now() - %s", (timedelta(days=IDLE_DAYS),))
