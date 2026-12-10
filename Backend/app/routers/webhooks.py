"""Webhooks from outside services.

  POST /api/webhooks/resend   delivery updates for the emails the studio sends (delivered, bounced, complained)
"""
import json
import logging

from fastapi import APIRouter, HTTPException, Request

from ..config import get_settings
from ..services import email as mail

log = logging.getLogger("deepwork.webhooks")
router = APIRouter(prefix="/api/webhooks", tags=["webhooks"])


@router.post("/resend")
async def resend(request: Request):
    if not get_settings().resend_webhook_secret:
        raise HTTPException(503, "Email webhooks are not set up")
    body = await request.body()
    if not mail.verify_webhook(dict(request.headers), body):
        raise HTTPException(401, "Bad signature")
    try:
        event = json.loads(body)
    except ValueError:
        raise HTTPException(400, "Not JSON")
    if isinstance(event, dict):
        mail.apply_webhook(event)
    return {"ok": True}
