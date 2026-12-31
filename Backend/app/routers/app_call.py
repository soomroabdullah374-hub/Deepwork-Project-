"""Calls over the internet (services/app_live.py): the socket the phone app talks through, the one the dashboard's browser
follows or joins a call with, and the few requests around them."""
import asyncio
import json
import logging

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel

from ..config import get_settings
from ..deps import app_limit, app_user, call_limit, client_ip, current_user, socket_limit
from ..security import make_call_ticket, read_call_ticket
from ..services import app_auth, app_live

log = logging.getLogger("deepwork.app_call")

router = APIRouter(prefix="/api/app", tags=["calls in the app"])
dashboard = APIRouter(prefix="/api/live", tags=["calls in the app"])

FIRST_WORDS = 10.0      # seconds to say who you are after connecting


async def _hello(ws: WebSocket) -> dict:
    """The first message on a socket: who is there, and what for. Tokens come this way because addresses end up in logs."""
    if not socket_limit.allow(client_ip(ws)):
        raise app_live.Refused("busy")
    try:
        async with asyncio.timeout(FIRST_WORDS):
            m = json.loads(await ws.receive_text())
    except (TimeoutError, ValueError, KeyError, TypeError):
        return {}
    return m if isinstance(m, dict) else {}


async def _no(ws: WebSocket, code: str, text: str) -> None:
    try:
        await ws.send_json({"type": "error", "code": code, "text": text})
        await ws.close()
    except (RuntimeError, WebSocketDisconnect, OSError):
        pass    # they are gone already


@router.websocket("/call")
async def app_call(ws: WebSocket):
    """A call from the phone app. The first message: {"type": "start", "token", "lang"?} for a call with Fin, with "about"
    to change the order of an earlier call (its reference) or to ask about an order (its number) or a service (its code),
    "answer" to pick up a call from the team, or "resume" to come back to a call."""
    await ws.accept()
    try:
        first = await _hello(ws)
        user = await asyncio.to_thread(app_auth.user_for, str(first.get("token") or ""))
        if not user:
            await _no(ws, "signin", "Please sign in again.")
            return
        if not call_limit.allow(str(user["id"])):
            raise app_live.Refused("busy")
        call = await app_live.start(ws, user, first)
    except app_live.Refused as e:
        await _no(ws, e.code, e.text)
        return
    except WebSocketDisconnect:
        return
    except Exception:
        log.exception("a call in the app could not start")
        await _no(ws, "down", app_live.WHY_NOT["down"])
        return
    await call.serve(ws)


@router.get("/ringing", dependencies=[Depends(app_limit)])
async def ringing(user: dict = Depends(app_user)):
    """Is the team calling this customer right now? Asked while the app is open, in case the notification did not come."""
    return {"call": app_live.ringing_for(user["id"])}


@router.post("/ringing/{ref}/decline", dependencies=[Depends(app_limit)])
async def decline(ref: str, user: dict = Depends(app_user)):
    call = app_live.LIVE.get(ref)
    if call and call.user["id"] == user["id"] and call.ringing is not None:
        await call.end("declined")
    return {"ok": True}


# ---------------------------------------------------------------- the dashboard

class TicketIn(BaseModel):
    talk: bool = False


@dashboard.post("/{ref}/ticket")
async def ticket(ref: str, body: TicketIn, user: dict = Depends(current_user)):
    """The dashboard's browser connects to this API directly for the sound of a call. This lets it in, for half a minute."""
    if body.talk and user["role"] == "Viewer":
        raise HTTPException(403, "Viewers can listen but not take a call. Ask the owner for Staff access.")
    call = app_live.LIVE.get(ref)
    if not call:
        raise HTTPException(409, "That call has ended.")
    if body.talk and call.desk and call.desk.name != user["name"]:
        raise HTTPException(409, f"{call.desk.name} is already on this call.")
    return _ticket("audio", ref, user, body.talk)


def _ticket(to: str, ref: str, user: dict, talk: bool = False) -> dict:
    base = get_settings().public_api_url.rstrip("/")
    return {"url": "ws" + base.removeprefix("http") + "/api/live/" + to, "ticket": make_call_ticket(ref, user["name"], talk)}


@dashboard.post("/alerts")
async def alerts_ticket(user: dict = Depends(current_user)):
    return _ticket("alerts", "alerts", user)


@dashboard.websocket("/alerts")
async def alerts(ws: WebSocket):
    """An open dashboard waits here for callers who ask for a person: {"type": "waiting", "calls": [...]} whenever that changes."""
    await ws.accept()
    try:
        t = read_call_ticket(str((await _hello(ws)).get("ticket") or ""))
        if not t or t["ref"] != "alerts":
            raise app_live.Refused("gone")
    except app_live.Refused as e:
        await _no(ws, e.code, e.text)
        return
    except WebSocketDisconnect:
        return
    await app_live.watch(ws)


@dashboard.websocket("/audio")
async def audio(ws: WebSocket):
    """Someone at the dashboard follows a call, or talks in it. The first message: {"ticket"}."""
    await ws.accept()
    try:
        t = read_call_ticket(str((await _hello(ws)).get("ticket") or ""))
        call = app_live.LIVE.get(t["ref"]) if t else None
        if not call:
            raise app_live.Refused("gone")
    except app_live.Refused as e:
        await _no(ws, e.code, e.text)
        return
    except WebSocketDisconnect:
        return
    await call.sit(app_live.Desk(ws, t["name"], bool(t["talk"])))
