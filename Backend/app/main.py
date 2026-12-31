"""DeepWork API: serves the website (public endpoints), the dashboard and the phone app (signed-in endpoints)."""
import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import db
from .config import get_settings
from .routers import actions, app_api, app_call, auth, mail_setup, public, screens, voice, webhooks
from .security import hash_password
from .services import email as mail
from .services import app_auth, app_link, app_live, app_users, busy_line, callbacks, fin_voice, llm, phone, push, visits

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("deepwork")


def ensure_owner() -> None:
    """Create the first dashboard user from ADMIN_EMAIL / ADMIN_PASSWORD when there is nobody yet."""
    s = get_settings()
    if not (s.admin_email and s.admin_password):
        return
    if db.one_row("SELECT 1 AS x FROM users LIMIT 1"):
        return
    db.run("INSERT INTO users (email, name, role, password_hash) VALUES (%s, %s, 'Owner', %s) ON CONFLICT (email) DO NOTHING",
           (s.admin_email.strip().lower(), s.admin_name, hash_password(s.admin_password)))
    log.info("Created the dashboard owner %s", s.admin_email)


async def email_worker() -> None:
    """Every 30 seconds: send queued emails (and at 7 pm the daily summary) and notifications, remind people whose call
    back is near and ring back callers who found every line busy. Every 2 minutes: close calls in the app that a stopped
    server left behind. Every 10 minutes: close phone calls whose connection dropped and forget phones that no longer have
    the app. Daily: delete what is only kept for a while (website visits after 400 days, the sound of calls after 30 days
    in the app and 90 on the phone line, old sign-in codes)."""
    n = 0
    while True:
        try:
            await asyncio.to_thread(callbacks.send_reminders)
            await asyncio.to_thread(mail.daily_summary)
            await asyncio.to_thread(mail.send_pending)
            await asyncio.to_thread(push.send_pending)
            await asyncio.to_thread(busy_line.dial_due)
            if n % 4 == 0:
                await asyncio.to_thread(app_live.close_lost)
            if n % 20 == 0:
                await asyncio.to_thread(fin_voice.close_stale_calls)
                await asyncio.to_thread(push.check_receipts)
            if n % 2880 == 0:   # once a day
                for prune in (visits.prune, app_users.prune_audio, app_auth.prune, push.prune, app_link.prune, phone.prune_recordings):
                    await asyncio.to_thread(prune)
        except Exception:  # keep the loop alive; the next pass retries
            log.exception("background worker")
        n += 1
        await asyncio.sleep(30)


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.open_pool()
    missing = db.one_row("SELECT to_regclass('public.orders') IS NULL AS missing")["missing"]
    if missing:
        log.error("The database has no tables yet. Run: python -m scripts.migrate")
    else:
        ensure_owner()
    task = asyncio.create_task(email_worker())
    s = get_settings()
    if s.secret_key == "change-me" or len(s.secret_key) < 32:
        log.warning("SECRET_KEY is not set to a long random string. Set it before going live.")
    log.info("Typed answers: %s · Calls in the app: %s · Phone line: %s · Email: %s",
             {"claude": "Claude", "grok": "Grok"}.get(llm.for_chat(), "rule-based"), "on" if s.app_calls_enabled else "off",
             "on" if s.voice_enabled else "off", "on" if not missing and mail.enabled() else "off (emails are queued)")
    yield
    task.cancel()
    await app_live.shut_down()
    db.close_pool()


app = FastAPI(title="DeepWork API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    field = ".".join(str(x) for x in first.get("loc", [])[1:]) or "request"
    return JSONResponse(status_code=422, content={"detail": f"Please check {field}: {first.get('msg', 'invalid value')}."})


@app.get("/api/health")
def health():
    db.one_row("SELECT 1 AS ok")
    s = get_settings()
    return {"ok": True, "llm": s.ai_enabled, "email": mail.enabled(), "voice": s.voice_enabled, "app_calls": s.app_calls_enabled}


app.include_router(public.router)
app.include_router(app_api.router)
app.include_router(app_call.router)
app.include_router(app_call.dashboard)
app.include_router(auth.router)
app.include_router(screens.router)
app.include_router(actions.router)
app.include_router(mail_setup.router)
app.include_router(webhooks.router)
app.include_router(voice.router)
