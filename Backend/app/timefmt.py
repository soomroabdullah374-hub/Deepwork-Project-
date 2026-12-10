"""Time helpers. Everything is stored in UTC and shown in the studio's time zone (Pakistan)."""
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from .config import get_settings

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def tz() -> ZoneInfo:
    return ZoneInfo(get_settings().timezone)


def now() -> datetime:
    return datetime.now(timezone.utc)


def local(dt: datetime) -> datetime:
    return dt.astimezone(tz())


def today_local() -> date:
    return now().astimezone(tz()).date()


def hhmm(dt: datetime) -> str:
    return local(dt).strftime("%H:%M")


def day_month(d: date | datetime) -> str:
    if isinstance(d, datetime):
        d = local(d).date()
    return f"{d.day} {MONTHS[d.month - 1]}"


def day_month_year(d: date | datetime) -> str:
    if isinstance(d, datetime):
        d = local(d).date()
    return f"{d.day} {MONTHS[d.month - 1]} {d.year}"


def day_offset(dt: datetime) -> int:
    """0 for today, 1 for yesterday, ... in the studio's time zone."""
    return (today_local() - local(dt).date()).days


def when_label(dt: datetime, with_time: bool = True, plain_today: bool = False) -> str:
    """'Today 16:14' (or '16:14'), 'Yesterday 08:08', '25 Nov' like the dashboard design."""
    off = day_offset(dt)
    if off == 0:
        return hhmm(dt) if plain_today else ("Today " + hhmm(dt) if with_time else "Today")
    if off == 1:
        return "Yesterday " + hhmm(dt) if with_time else "Yesterday"
    return day_month(dt)


def ago_label(dt: datetime) -> str:
    """'Just now', '5 min ago', '2 h ago', 'Yesterday', '3 days ago', '10 Nov'."""
    secs = (now() - dt).total_seconds()
    if secs < 90:
        return "Just now"
    if secs < 3600:
        return f"{int(secs // 60)} min ago"
    off = day_offset(dt)
    if off == 0:
        return f"{int(secs // 3600)} h ago"
    if off == 1:
        return "Yesterday"
    if off < 7:
        return f"{off} days ago"
    return day_month(dt)


def hours_since(dt: datetime) -> int:
    return int((now() - dt).total_seconds() // 3600)


def local_midnight(d: date) -> datetime:
    return datetime(d.year, d.month, d.day, tzinfo=tz())


def at_local(d: date, hh_mm: str) -> datetime:
    h, m = (int(x) for x in hh_mm.split(":"))
    return datetime(d.year, d.month, d.day, h, m, tzinfo=tz())


def mmss(seconds: int) -> str:
    seconds = max(0, int(seconds))
    return f"{seconds // 60}:{seconds % 60:02d}"


def days_ago_list(n: int) -> list[date]:
    t = today_local()
    return [t - timedelta(days=n - 1 - i) for i in range(n)]
