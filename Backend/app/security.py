"""Passwords (bcrypt) and dashboard session tokens (signed JWT)."""
from datetime import timedelta

import bcrypt
import jwt

from .config import get_settings
from .timefmt import now

ALGO = "HS256"


def hash_password(password: str) -> str:
    # bcrypt only reads the first 72 bytes
    return bcrypt.hashpw(password.encode("utf-8")[:72], bcrypt.gensalt(rounds=12)).decode("ascii")


def check_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8")[:72], hashed.encode("ascii"))
    except ValueError:
        return False


def make_token(user_id: int, email: str, role: str) -> str:
    s = get_settings()
    issued = now()
    payload = {"sub": str(user_id), "email": email, "role": role, "iat": issued, "exp": issued + timedelta(hours=s.session_hours)}
    return jwt.encode(payload, s.secret_key, algorithm=ALGO)


def read_token(token: str) -> dict | None:
    try:
        return jwt.decode(token, get_settings().secret_key, algorithms=[ALGO])
    except jwt.PyJWTError:
        return None


def read_session(token: str) -> dict | None:
    claims = read_token(token)
    return claims if claims and "sub" in claims and claims.get("purpose") is None else None


def make_invite_token(email: str, role: str, days: int = 7) -> str:
    issued = now()
    payload = {"purpose": "invite", "email": email.strip().lower(), "role": role, "iat": issued, "exp": issued + timedelta(days=days)}
    return jwt.encode(payload, get_settings().secret_key, algorithm=ALGO)


def read_invite_token(token: str) -> dict | None:
    claims = read_token(token)
    return claims if claims and claims.get("purpose") == "invite" else None


def make_call_ticket(ref: str, name: str, talk: bool, seconds: int = 30) -> str:
    """Lets one browser at the dashboard follow one live call, or talk in it."""
    issued = now()
    payload = {"purpose": "call", "ref": ref, "name": name, "talk": talk, "iat": issued, "exp": issued + timedelta(seconds=seconds)}
    return jwt.encode(payload, get_settings().secret_key, algorithm=ALGO)


def read_call_ticket(token: str) -> dict | None:
    claims = read_token(token)
    return claims if claims and claims.get("purpose") == "call" else None
