"""Endpoints for the phone app (App/): signing in, home, orders, requests, call backs, the chat, calls and the account.
Every endpoint outside /auth needs a signed-in phone: Authorization: Bearer <the token from signing in>."""
import asyncio
from datetime import date
from html import escape
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel, EmailStr, Field

from .. import db
from ..config import get_settings
from ..deps import app_chat_limit, app_forms_limit, app_limit, app_user, login_limit
from ..services import app_auth, app_calls, app_chat, app_live, app_orders, app_users, callbacks, push, settings_store
from ..services import email as mail

router = APIRouter(prefix="/api/app", tags=["phone app"])
signed_in = APIRouter(dependencies=[Depends(app_limit)])     # everything that needs an account


def _say(e: Exception) -> HTTPException:
    """The services' own errors carry the sentence for the customer and the status."""
    return HTTPException(e.code, str(e))


# ---------------------------------------------------------------- signing in

class CodeIn(BaseModel):
    email: EmailStr


class VerifyIn(BaseModel):
    email: EmailStr
    code: str = Field(min_length=4, max_length=12)
    name: str = Field(default="", max_length=80)       # "What should Fin call you?"
    device: str = Field(default="", max_length=80)     # "iPhone 16", for the list in the downloaded data


def _welcome(out: dict) -> dict:
    return {"token": out["token"], "me": app_users.me(out["user"])}


@router.get("/auth/options")
def auth_options():
    """Which ways to sign in work on this server, so the app does not offer one that can't."""
    s = get_settings()
    return {"email": mail.enabled() or s.local, "google": s.google_enabled}


@router.post("/auth/code", dependencies=[Depends(login_limit)])
def auth_code(body: CodeIn):
    try:
        return app_auth.send_code(str(body.email))
    except app_auth.AuthError as e:
        raise _say(e)


@router.post("/auth/verify", dependencies=[Depends(login_limit)])
def auth_verify(body: VerifyIn):
    try:
        return _welcome(app_auth.check_code(str(body.email), body.code, body.name, body.device))
    except app_auth.AuthError as e:
        raise _say(e)


@router.get("/auth/google", dependencies=[Depends(login_limit)])
def auth_google(challenge: str = Query(pattern=r"^[0-9a-f]{64}$"), return_to: str = Query(min_length=5, max_length=300)):
    """The app opens this in the phone's browser; it goes on to Google."""
    try:
        return RedirectResponse(app_auth.google_start(challenge, return_to), status_code=302)
    except app_auth.AuthError as e:
        raise _say(e)


@router.get("/auth/google/callback", dependencies=[Depends(login_limit)])
def auth_google_callback(state: str = "", code: str = "", error: str = ""):
    try:
        return RedirectResponse(app_auth.google_callback(state, code, error), status_code=302, headers={"Cache-Control": "no-store"})
    except app_auth.AuthError as e:   # a person reads this one in a browser
        return HTMLResponse(f"<!doctype html><meta name=viewport content='width=device-width'><title>DeepWork</title>"
                            f"<p style='font:18px/1.5 Arial,sans-serif;margin:48px 24px;color:#141413'>{escape(str(e))}</p>", status_code=e.code)


class GoogleIn(BaseModel):
    code: str = Field(min_length=20, max_length=200)
    verifier: str = Field(min_length=43, max_length=128)
    name: str = Field(default="", max_length=80)
    device: str = Field(default="", max_length=80)


@router.post("/auth/google/finish", dependencies=[Depends(login_limit)])
def auth_google_finish(body: GoogleIn):
    try:
        return _welcome(app_auth.google_finish(body.code, body.verifier, body.name, body.device))
    except app_auth.AuthError as e:
        raise _say(e)


class SignOutIn(BaseModel):
    push: str = Field(default="", max_length=240)      # this phone's notification token


@signed_in.post("/auth/signout")
def auth_signout(body: SignOutIn, user: dict = Depends(app_user)):
    if body.push:
        push.forget(body.push, user["id"])
    app_auth.sign_out(user["session_id"])
    return {"ok": True}


# ---------------------------------------------------------------- the account

class SettingsIn(BaseModel):
    lang: Literal["en", "ur"] | None = None
    speed: Literal[0, 1, 2] | None = None
    captions: bool | None = None
    recordings: bool | None = None
    updates: bool | None = None
    news: bool | None = None


class MeIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    business: str | None = Field(default=None, max_length=120)
    phone: str | None = Field(default=None, max_length=40)
    settings: SettingsIn | None = None


@signed_in.get("/me")
def me(user: dict = Depends(app_user)):
    return app_users.me(user)


@signed_in.patch("/me")
def me_change(body: MeIn, user: dict = Depends(app_user)):
    return app_users.update(user, name=body.name, business=body.business, phone=body.phone,
                            settings=body.settings.model_dump(exclude_none=True) if body.settings else None)


@signed_in.get("/me/export")
def me_export(user: dict = Depends(app_user)):
    """"Download my data"."""
    return app_users.export(user)


@signed_in.delete("/me/recordings")
def me_recordings(user: dict = Depends(app_user)):
    return {"deleted": app_users.delete_recordings(user)}


@signed_in.delete("/me")
async def me_delete(user: dict = Depends(app_user)):
    await app_live.hang_up(user["id"])
    await asyncio.to_thread(app_users.delete_account, user)
    await app_live.hang_up(user["id"])      # one that began on another phone in the meantime
    return {"ok": True}


class PushIn(BaseModel):
    token: str = Field(min_length=10, max_length=240)
    platform: Literal["ios", "android", ""] = ""


@signed_in.post("/me/push")
def me_push(body: PushIn, user: dict = Depends(app_user)):
    if not push.register(user["id"], body.token, body.platform):
        raise HTTPException(422, "That is not a notification token.")
    return {"ok": True}


# ---------------------------------------------------------------- home and orders

@signed_in.get("/home")
def home(user: dict = Depends(app_user)):
    return app_orders.home(user)


@signed_in.get("/orders")
def my_orders(user: dict = Depends(app_user)):
    return app_orders.mine(user)


@signed_in.get("/orders/{number}")
def one_order(number: str, user: dict = Depends(app_user)):
    v = app_orders.find(user, number)
    if not v:
        raise HTTPException(404, "No order with that number. Check your confirmation message, or ask Fin.")
    return v


@signed_in.post("/updates/seen")
def updates_seen(user: dict = Depends(app_user)):
    app_orders.seen(user)
    return {"ok": True}


class ServiceRequest(BaseModel):
    code: str = Field(min_length=3, max_length=12)
    qty: int = Field(default=1, ge=1, le=100)
    addons: list[str] = Field(default_factory=list, max_length=6)


@signed_in.post("/requests/service", dependencies=[Depends(app_forms_limit)])
def request_service(body: ServiceRequest, tasks: BackgroundTasks, user: dict = Depends(app_user)):
    try:
        out = app_orders.request_service(user, body.code, body.qty, body.addons)
    except app_orders.BadRequest as e:
        raise _say(e)
    tasks.add_task(mail.send_pending)
    return out


class ProjectIn(BaseModel):
    services: list[str] = Field(min_length=1, max_length=18)
    business: str = Field(default="", max_length=120)
    about: str = Field(default="", max_length=600)
    budget: int = Field(ge=0, lt=len(app_orders.BUDGETS))
    when: int = Field(ge=0, lt=len(app_orders.TIMINGS))
    updates: list[Literal["app", "email", "whatsapp"]] = Field(default_factory=lambda: ["app"], max_length=3)
    phone: str = Field(default="", max_length=40)      # for WhatsApp


@signed_in.post("/requests/project", dependencies=[Depends(app_forms_limit)])
def request_project(body: ProjectIn, tasks: BackgroundTasks, user: dict = Depends(app_user)):
    try:
        out = app_orders.request_project(user, **body.model_dump())
    except app_orders.BadRequest as e:
        raise _say(e)
    tasks.add_task(mail.send_pending)
    return out


# ---------------------------------------------------------------- call backs

@signed_in.get("/callbacks")
def callback_times(keep: int | None = None, user: dict = Depends(app_user)):
    """The days and times to pick from, and the calls already booked. `keep`: the booking whose time is being changed."""
    return {"days": callbacks.app_days(keep=keep, user_id=user["id"]), "booked": callbacks.upcoming(user["id"]), "with": settings_store.owner_name(),
            "phone": user["phone"]}


class CallbackIn(BaseModel):
    date: date
    time: str = Field(pattern=r"^\d\d:\d\d$")
    way: Literal["app", "phone"] = "app"
    phone: str = Field(default="", max_length=40)
    topic: str = Field(default="", max_length=120)
    note: str = Field(default="", max_length=600)
    replaces: int | None = None                         # "Change the time"


@signed_in.post("/callbacks", dependencies=[Depends(app_forms_limit)])
def callback_book(body: CallbackIn, tasks: BackgroundTasks, user: dict = Depends(app_user)):
    key = ""
    if body.replaces is not None:
        if not db.one_row("SELECT 1 AS x FROM callbacks WHERE id = %s AND user_id = %s", (body.replaces, user["id"])):
            raise HTTPException(404, "That call is not on this account.")
        key = callbacks.booking_key(body.replaces)
    try:
        out = callbacks.book(name=user["name"] or user["email"], phone=body.phone, day=body.date, hhmm=body.time, topic=body.topic, source="app",
                             replaces=body.replaces, key=key, email=user["email"], user_id=user["id"], way=body.way, note=body.note)
    except callbacks.SlotTaken as e:
        raise HTTPException(409, str(e))
    except callbacks.BadSlot as e:
        raise HTTPException(422, str(e))
    if body.way == "phone" and not user["phone"]:
        db.run("UPDATE app_users SET phone = %s WHERE id = %s", (body.phone.strip(), user["id"]))
    tasks.add_task(mail.send_pending)
    booked = next(b for b in callbacks.upcoming(user["id"]) if b["id"] == out["id"])
    return booked | {"with": settings_store.owner_name()}


# ---------------------------------------------------------------- the chat

@signed_in.get("/chat")
def chat_history(before: int | None = None, user: dict = Depends(app_user)):
    return app_chat.history(user, before)


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=1000)


@signed_in.post("/chat", dependencies=[Depends(app_chat_limit)])
async def chat(body: ChatIn, tasks: BackgroundTasks, user: dict = Depends(app_user)):
    if not body.message.strip():
        raise HTTPException(422, "Type a message first.")
    out = await app_chat.reply(user, body.message)
    if out["passed_on"]:
        tasks.add_task(mail.send_pending)
    return out


# ---------------------------------------------------------------- calls

@signed_in.get("/calls")
def calls(user: dict = Depends(app_user)):
    return {"calls": app_calls.history(user)}


@signed_in.get("/calls/{ref}")
def call_summary(ref: str, user: dict = Depends(app_user)):
    try:
        return app_calls.summary(user, ref)
    except app_calls.CallError as e:
        raise _say(e)


class CallEdit(BaseModel):
    rows: dict[str, str] = Field(min_length=1, max_length=20)


@signed_in.patch("/calls/{ref}")
def call_edit(ref: str, body: CallEdit, user: dict = Depends(app_user)):
    try:
        return app_calls.edit(user, ref, body.rows)
    except app_calls.CallError as e:
        raise _say(e)


@signed_in.post("/calls/{ref}/send", dependencies=[Depends(app_forms_limit)])
def call_send(ref: str, tasks: BackgroundTasks, user: dict = Depends(app_user)):
    try:
        out = app_calls.send(user, ref)
    except (app_calls.CallError, app_orders.BadRequest) as e:
        raise _say(e)
    tasks.add_task(mail.send_pending)
    return out


class RatingIn(BaseModel):
    stars: int = Field(ge=1, le=5)


@signed_in.post("/calls/{ref}/rating")
def call_rating(ref: str, body: RatingIn, user: dict = Depends(app_user)):
    try:
        app_calls.rate(user, ref, body.stars)
    except app_calls.CallError as e:
        raise _say(e)
    return {"ok": True}


@signed_in.delete("/calls/{ref}/recording")
def call_recording_delete(ref: str, user: dict = Depends(app_user)):
    try:
        app_calls.delete_recording(user, ref)
    except app_calls.CallError as e:
        raise _say(e)
    return {"ok": True}


router.include_router(signed_in)
