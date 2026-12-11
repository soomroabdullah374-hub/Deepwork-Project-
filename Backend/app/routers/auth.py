"""Dashboard sign-in. Five wrong passwords lock the account for fifteen minutes."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from .. import db
from ..deps import current_user, login_limit
from ..security import check_password, hash_password, make_token, read_invite_token
from ..services import settings_store
from ..timefmt import now

router = APIRouter(prefix="/api/auth", tags=["auth"])
MAX_TRIES = 5
LOCK_MINUTES = 15


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=1, max_length=200)


@router.post("/login", dependencies=[Depends(login_limit)])
def login(body: LoginIn):
    email = body.email.strip().lower()
    with db.tx() as c:
        u = c.execute("SELECT * FROM users WHERE lower(email) = %s FOR UPDATE", (email,)).fetchone()
        if u and u["locked_until"] and u["locked_until"] > now():
            mins = max(1, int((u["locked_until"] - now()).total_seconds() // 60) + 1)
            raise HTTPException(423, {"message": f"Too many wrong tries. Try again in {mins} minutes.", "left": 0})
        if not u or not check_password(body.password, u["password_hash"]):
            left = MAX_TRIES - 1
            if u:
                fails = u["failed_logins"] + 1
                locked = fails >= MAX_TRIES
                c.execute("UPDATE users SET failed_logins = %s, locked_until = CASE WHEN %s THEN now() + make_interval(mins => %s) ELSE NULL END WHERE id = %s",
                          (0 if locked else fails, locked, LOCK_MINUTES, u["id"]))
                left = 0 if locked else MAX_TRIES - fails
            else:
                check_password(body.password, "$2b$12$" + "x" * 53)  # same work as a real check
            raise HTTPException(401, {"message": "That email and password do not match.", "left": left})
        c.execute("UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = now() WHERE id = %s", (u["id"],))
    return {"token": make_token(u["id"], u["email"], u["role"]), "user": {"id": u["id"], "email": u["email"], "name": u["name"], "role": u["role"]}}


@router.get("/me")
def me(user: dict = Depends(current_user)):
    return {"user": user}


class PasswordIn(BaseModel):
    current: str
    new: str = Field(min_length=8, max_length=200)


@router.post("/password")
def change_password(body: PasswordIn, user: dict = Depends(current_user)):
    row = db.one_row("SELECT password_hash FROM users WHERE id = %s", (user["id"],))
    if not row or not check_password(body.current, row["password_hash"]):
        raise HTTPException(400, "Your current password is not right.")
    db.run("UPDATE users SET password_hash = %s WHERE id = %s", (hash_password(body.new), user["id"]))
    return {"ok": True}


class AcceptIn(BaseModel):
    token: str = Field(min_length=10, max_length=2000)
    name: str = Field(min_length=1, max_length=120)
    password: str = Field(min_length=8, max_length=200)


@router.get("/invite")
def check_invite(token: str):
    """Who an invite link is for, so the sign-in page can greet them."""
    claims = read_invite_token(token)
    if not claims:
        raise HTTPException(400, "This invite link has expired. Ask the owner for a new one.")
    inv = _open_invite(settings_store.get("business"), claims["email"])
    if not inv:
        raise HTTPException(400, "This invite was withdrawn. Ask the owner for a new one.")
    return {"email": claims["email"], "role": inv.get("role") or claims["role"]}


def _open_invite(business: dict, email: str) -> dict | None:
    """The invite still open for this address, or None once it was withdrawn or used."""
    return next((i for i in business.get("invites", []) if isinstance(i, dict) and i.get("email") == email), None)


@router.post("/invite/accept", dependencies=[Depends(login_limit)])
def accept_invite(body: AcceptIn):
    claims = read_invite_token(body.token)
    if not claims:
        raise HTTPException(400, "This invite link has expired. Ask the owner for a new one.")
    email = claims["email"]
    with db.tx() as c:
        b = settings_store.get("business", c)
        invites = [i for i in b.get("invites", []) if isinstance(i, dict)]
        inv = _open_invite(b, email)
        if not inv:
            raise HTTPException(400, "This invite was withdrawn. Ask the owner for a new one.")
        # the owner can change the role of an open invite, so the stored role wins over the one in the link
        role = next((r for r in (inv.get("role"), claims.get("role")) if r in ("Staff", "Viewer")), "Staff")
        if c.execute("SELECT 1 AS x FROM users WHERE lower(email) = %s", (email,)).fetchone():
            raise HTTPException(409, "You already have an account. Sign in instead.")
        u = c.execute("""INSERT INTO users (email, name, role, password_hash, last_login_at) VALUES (%s, %s, %s, %s, now())
                         RETURNING id, email, name, role""", (email, body.name.strip(), role,
                                                              hash_password(body.password))).fetchone()
        b["invites"] = [i for i in invites if i["email"] != email]
        settings_store.put("business", b, body.name.strip(), c)
    return {"token": make_token(u["id"], u["email"], u["role"]), "user": u}
