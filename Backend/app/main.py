"""DeepWork API: serves the website (public endpoints), the dashboard and the phone app (signed-in endpoints)."""
import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import db, worker
from .config import get_settings
from .routers import actions, app_api, app_call, auth, mail_setup, public, screens, voice, webhooks
from .security import hash_password
from .services import email as mail
from .services import app_live, llm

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


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.open_pool()
    missing = db.one_row("SELECT to_regclass('public.orders') IS NULL AS missing")["missing"]
    if missing:
        log.error("The database has no tables yet. Run: python -m scripts.migrate")
    else:
        ensure_owner()
    task = asyncio.create_task(worker.run())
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


@app.get("/api/up")
async def up():
    """For the host, which asks every few seconds whether the server still answers. It leaves the database alone: otherwise
    Neon could never put it to sleep."""
    return {"ok": True}


@app.get("/api/health")
def health():
    """For people: is the database there, and which services are switched on?"""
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
