"""Settings > Email sending: connect the Google account, test it live, choose which emails go out.

  GET    /api/mail/setup    what is set up now (never the password)
  POST   /api/mail/test     sign in and send a test email; each step is reported as it happens (one JSON object a line)
  PUT    /api/mail/setup    save an account that passed the test, or only change which emails are on
  DELETE /api/mail/setup    stop sending and forget the password
"""
import json
import re

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, EmailStr, Field, field_validator

from .. import db
from ..deps import current_user, no_viewers, owner_only
from ..services import email as mail
from ..services import email_types, mail_account

router = APIRouter(prefix="/api/mail", tags=["email setup"], dependencies=[Depends(no_viewers)])


@router.get("/setup")
def setup(user: dict = Depends(current_user)):
    return {"account": mail_account.view(), "groups": email_types.for_dashboard(), "you": user["email"], "owner": user["role"] == "Owner"}


class AccountIn(BaseModel):
    address: str = Field(max_length=200)
    password: str = Field(default="", max_length=60)     # empty: the saved one, if the address is the same
    port: int = 587
    from_name: str = Field(default="DeepWork", max_length=80)
    reply_to: str = Field(default="", max_length=200)

    @field_validator("address", "reply_to")
    @classmethod
    def _address(cls, v: str) -> str:
        v = v.strip()
        if v and not mail_account.ADDRESS.fullmatch(v):
            raise ValueError("enter a full email address")
        return v

    @field_validator("from_name")
    @classmethod
    def _one_line(cls, v: str) -> str:
        return " ".join(v.split()) or "DeepWork"

    @field_validator("port")
    @classmethod
    def _port(cls, v: int) -> int:
        if v not in mail_account.PORTS:
            raise ValueError("use 587 or 465")
        return v


def _account(body: AccountIn) -> dict:
    """The account to test or save, with the password typed in, or the saved one when the field was left empty."""
    if not body.address:
        raise HTTPException(422, "Enter the full address, like orders@gmail.com or orders@yourcompany.com.")
    pw = mail_account.clean_password(body.password)
    if not pw:
        old = mail_account.account()
        if not old or old["address"].lower() != body.address.lower():
            raise HTTPException(422, "Paste the app password from Google.")
        pw = old["password"]
    if not re.fullmatch(r"[a-z]{16}", pw):
        raise HTTPException(422, "An app password has 16 letters. Check you copied the right thing.")
    return {"address": body.address, "password": pw, "port": body.port, "from_name": body.from_name, "reply_to": body.reply_to or body.address}


class TestIn(AccountIn):
    to: EmailStr


TEST_SUBJECT = "Your DeepWork emails are connected"


@router.post("/test")
def test(body: TestIn, user: dict = Depends(owner_only)):
    acc, to = _account(body), str(body.to)
    text = ("Hello, this is a test from your DeepWork dashboard.\n"
            f"If you can read this, customers will get their order confirmations, call summaries and updates from {acc['address']}.")
    html = mail.render_html(TEST_SUBJECT, text)

    def lines():
        for part in mail_account.test(acc, to, TEST_SUBJECT, text, html):
            if part.get("id"):   # it went out, so it belongs in the Email log and in the day's count
                db.run("""INSERT INTO email_log (kind, to_email, status, subject, body, html, provider, provider_id, attempts, sent_at)
                          VALUES ('Test email', %s, 'Sent', %s, %s, %s, 'gmail', %s, 1, now())""",
                       (to, TEST_SUBJECT, text, html, part.pop("id")))
            yield json.dumps(part) + "\n"

    return StreamingResponse(lines(), media_type="application/x-ndjson", headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


class SaveIn(AccountIn):
    address: str = Field(default="", max_length=200)     # empty: keep the account, change only the emails
    types: dict[str, bool] = Field(default_factory=dict)
    proof: str = Field(default="", max_length=120)       # from the last line of a test that passed


@router.put("/setup")
def save(body: SaveIn, user: dict = Depends(owner_only)):
    on = {k: v for k, v in body.types.items() if k in email_types.DEFAULTS}
    if not body.address:
        if not mail_account.connected():
            raise HTTPException(409, "Connect a Gmail account first.")
        mail_account.save_types(on, user["name"])
        return {"ok": True, "account": mail_account.view()}
    acc = _account(body)
    if not mail_account.proven(body.proof, acc["address"], acc["password"], acc["port"]):
        raise HTTPException(409, "Send a test first. Nothing is saved until the test works.")
    mail_account.save(**acc, on=on, by=user["name"])
    mail.send_soon()   # whatever waited for an account goes out now
    return {"ok": True, "account": mail_account.view()}


@router.delete("/setup")
def remove(user: dict = Depends(owner_only)):
    mail_account.remove(user["name"])
    return {"ok": True, "account": mail_account.view()}
