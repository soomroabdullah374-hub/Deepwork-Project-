"""What time it is for somebody, from their phone number. Shown beside a call back, so nobody is rung at night."""
import re
from datetime import datetime
from zoneinfo import ZoneInfo

from ..timefmt import now, tz

# dialling code: [place, its time zone], or the most eastern and the most western one where a country has several
CODES = {
    "1": ["US or Canada", "America/New_York", "America/Los_Angeles"], "7": ["Russia or Kazakhstan", "Asia/Vladivostok", "Europe/Moscow"],
    "20": ["Cairo", "Africa/Cairo"], "27": ["Johannesburg", "Africa/Johannesburg"], "30": ["Athens", "Europe/Athens"],
    "31": ["Amsterdam", "Europe/Amsterdam"], "32": ["Brussels", "Europe/Brussels"], "33": ["Paris", "Europe/Paris"],
    "34": ["Madrid", "Europe/Madrid"], "36": ["Budapest", "Europe/Budapest"], "39": ["Rome", "Europe/Rome"],
    "40": ["Bucharest", "Europe/Bucharest"], "41": ["Zurich", "Europe/Zurich"], "43": ["Vienna", "Europe/Vienna"],
    "44": ["London", "Europe/London"], "45": ["Copenhagen", "Europe/Copenhagen"], "46": ["Stockholm", "Europe/Stockholm"],
    "47": ["Oslo", "Europe/Oslo"], "48": ["Warsaw", "Europe/Warsaw"], "49": ["Berlin", "Europe/Berlin"],
    "52": ["Mexico", "America/Cancun", "America/Tijuana"], "55": ["Brazil", "America/Sao_Paulo", "America/Rio_Branco"],
    "60": ["Kuala Lumpur", "Asia/Kuala_Lumpur"], "61": ["Australia", "Australia/Sydney", "Australia/Perth"],
    "62": ["Indonesia", "Asia/Jayapura", "Asia/Jakarta"], "63": ["Manila", "Asia/Manila"], "64": ["Auckland", "Pacific/Auckland"],
    "65": ["Singapore", "Asia/Singapore"], "66": ["Bangkok", "Asia/Bangkok"], "81": ["Tokyo", "Asia/Tokyo"], "82": ["Seoul", "Asia/Seoul"],
    "84": ["Hanoi", "Asia/Ho_Chi_Minh"], "86": ["Beijing", "Asia/Shanghai"], "90": ["Istanbul", "Europe/Istanbul"],
    "91": ["India", "Asia/Kolkata"], "92": ["Pakistan", "Asia/Karachi"], "93": ["Kabul", "Asia/Kabul"], "94": ["Colombo", "Asia/Colombo"],
    "98": ["Tehran", "Asia/Tehran"], "212": ["Casablanca", "Africa/Casablanca"], "213": ["Algiers", "Africa/Algiers"],
    "216": ["Tunis", "Africa/Tunis"], "233": ["Accra", "Africa/Accra"], "234": ["Lagos", "Africa/Lagos"], "251": ["Addis Ababa", "Africa/Addis_Ababa"],
    "254": ["Nairobi", "Africa/Nairobi"], "255": ["Dar es Salaam", "Africa/Dar_es_Salaam"], "256": ["Kampala", "Africa/Kampala"],
    "351": ["Lisbon", "Europe/Lisbon"], "353": ["Dublin", "Europe/Dublin"], "358": ["Helsinki", "Europe/Helsinki"],
    "380": ["Kyiv", "Europe/Kyiv"], "420": ["Prague", "Europe/Prague"], "852": ["Hong Kong", "Asia/Hong_Kong"], "880": ["Dhaka", "Asia/Dhaka"],
    "886": ["Taipei", "Asia/Taipei"], "960": ["Malé", "Indian/Maldives"], "961": ["Beirut", "Asia/Beirut"], "962": ["Amman", "Asia/Amman"],
    "964": ["Baghdad", "Asia/Baghdad"], "965": ["Kuwait", "Asia/Kuwait"], "966": ["Riyadh", "Asia/Riyadh"], "968": ["Muscat", "Asia/Muscat"],
    "971": ["Dubai", "Asia/Dubai"], "973": ["Bahrain", "Asia/Bahrain"], "974": ["Doha", "Asia/Qatar"], "977": ["Kathmandu", "Asia/Kathmandu"],
}


def _hours(zone: str, at: datetime) -> float:
    """How far that place's clock is ahead of the studio's."""
    return (at.astimezone(ZoneInfo(zone)).utcoffset() - at.astimezone(tz()).utcoffset()).total_seconds() / 3600


def _n(h: float) -> str:
    h = abs(h)
    return f"{h:.0f}" if h == int(h) else f"{h:.2f}".rstrip("0")


def of_phone(phone: str | None) -> list[str] | None:
    """['London', '5 h behind you'], or None for a number whose clock runs like the studio's or whose country is not known."""
    d = re.sub(r"[^\d+]", "", phone or "")
    d = d[1:] if d.startswith("+") else d[2:] if d.startswith("00") else ""
    place = next((CODES[d[:k]] for k in (3, 2, 1) if d[:k] in CODES), None)
    if not place:
        return None
    near, far = (f(_hours(z, now()) for z in place[1:]) for f in (max, min))
    if near == far == 0:
        return None
    if near < 0 or far > 0:   # all of it on one side of the studio's clock
        a, b = sorted((abs(near), abs(far)))
        return [place[0], (_n(a) if a == b else f"{_n(a)} to {_n(b)}") + " h " + ("behind" if near < 0 else "ahead of") + " you"]
    return [place[0], f"{_n(far)} h behind to {_n(near)} h ahead"]
