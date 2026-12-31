"""Request dependencies: the signed-in dashboard user, and simple rate limits for public forms."""
import ipaddress
import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import Depends, HTTPException, Request, status
from fastapi.requests import HTTPConnection

from . import db
from .config import get_settings
from .security import read_session
from .services import app_auth


def current_user(request: Request) -> dict:
    auth = request.headers.get("authorization", "")
    token = auth[7:].strip() if auth.lower().startswith("bearer ") else request.cookies.get("dw_session", "")
    claims = read_session(token) if token else None
    if not claims:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in again.")
    user = db.one_row("SELECT id, email, name, role FROM users WHERE id = %s", (int(claims["sub"]),))
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in again.")
    return user


def app_user(request: Request) -> dict:
    """The customer signed in to the phone app: their row, with session_id for this phone."""
    auth = request.headers.get("authorization", "")
    user = app_auth.user_for(auth[7:].strip()) if auth.lower().startswith("bearer ") else None
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in again.")
    return user


def owner_only(user: dict = Depends(current_user)) -> dict:
    if user["role"] != "Owner":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the owner can change this.")
    return user


# Actions a Viewer may still take: they change nothing that others rely on.
VIEWER_ACTIONS = {"inbox_read", "test_question", "mark_notifications_read"}


def no_viewers(request: Request, user: dict = Depends(current_user)) -> None:
    """Viewers can open every screen but not change anything."""
    if user["role"] != "Viewer" or request.method in ("GET", "HEAD"):
        return
    endpoint = request.scope.get("endpoint")
    if getattr(endpoint, "__name__", "") not in VIEWER_ACTIONS:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Viewers can look around but not change anything. Ask the owner for Staff access.")


def client_ip(request: HTTPConnection) -> str:
    """The visitor's address. Behind a host's front door that is what the door writes in CLIENT_IP_HEADER. Only a header the
    door always writes itself will do: X-Forwarded-For can start with whatever a visitor makes up, so anyone could pick a new
    address for each request. One household has a whole block of IPv6 addresses; it counts as one visitor."""
    name = get_settings().client_ip_header
    seen = (request.headers.get(name, "") if name else "").strip() or (request.client.host if request.client else "unknown")
    try:
        ip = ipaddress.ip_address(seen)
    except ValueError:
        return seen[:64]
    return str(ipaddress.ip_network((ip, 64), strict=False)) if ip.version == 6 and not ip.ipv4_mapped else seen


class RateLimiter:
    """At most `limit` requests per `window` seconds for each visitor (in memory, per process). With `by_session`, for
    each signed-in phone: many phones on mobile data share one address. (A made-up session gets past this, and is then
    turned away by app_user.)"""

    def __init__(self, limit: int, window: float, by_session: bool = False):
        self.limit, self.window, self.by_session = limit, window, by_session
        self.hits: dict[str, deque] = defaultdict(deque)
        self.lock = Lock()

    def __call__(self, request: Request) -> None:
        if not self.allow((request.headers.get("authorization") if self.by_session else None) or client_ip(request)):
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many requests. Please wait a minute and try again.")

    def allow(self, key: str) -> bool:
        """Count one more from this visitor. False when it is one too many."""
        t = time.monotonic()
        with self.lock:
            q = self.hits[key]
            while q and t - q[0] > self.window:
                q.popleft()
            if len(q) >= self.limit:
                return False
            q.append(t)
            if len(self.hits) > 10_000:  # forget old visitors
                for k in [k for k, v in self.hits.items() if not v or t - v[-1] > self.window][:5000]:
                    self.hits.pop(k, None)
            return True


forms_limit = RateLimiter(limit=8, window=60)
chat_limit = RateLimiter(limit=20, window=60)
lookup_limit = RateLimiter(limit=30, window=60)
login_limit = RateLimiter(limit=10, window=60)
visit_limit = RateLimiter(limit=120, window=60)   # page views and the 30-second "still here" reports
app_limit = RateLimiter(limit=120, window=60, by_session=True)       # the phone app: reading and small changes
app_forms_limit = RateLimiter(limit=8, window=60, by_session=True)   # requests and bookings
app_chat_limit = RateLimiter(limit=20, window=60, by_session=True)
socket_limit = RateLimiter(limit=60, window=60)     # calls: sockets opened from one address, before we know who it is
call_limit = RateLimiter(limit=12, window=60)       # and calls started or taken up again by one customer
