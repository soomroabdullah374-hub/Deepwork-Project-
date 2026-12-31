"""How Fin's words are read out. The captions show "$2,400" and "DW-2026-0042"; the voice gets "two thousand four hundred
dollars" and "D W, two zero two six, zero zero four two". The quick voice models read bare numbers unreliably."""
import re

ONES = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen "
        "eighteen nineteen").split()
TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]
ORDINAL = {"one": "first", "two": "second", "three": "third", "five": "fifth", "eight": "eighth", "nine": "ninth", "twelve": "twelfth"}
MONTHS = {"jan": "January", "feb": "February", "mar": "March", "apr": "April", "may": "May", "jun": "June", "jul": "July", "aug": "August",
          "sep": "September", "oct": "October", "nov": "November", "dec": "December"}
MONTH = r"(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b"


def number(n: int) -> str:
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + (f"-{ONES[n % 10]}" if n % 10 else "")
    if n < 1000:
        return f"{ONES[n // 100]} hundred" + (f" and {number(n % 100)}" if n % 100 else "")
    for size, name in ((10 ** 9, "billion"), (10 ** 6, "million"), (1000, "thousand")):
        if n >= size:
            left = n % size
            return f"{number(n // size)} {name}" + ((" and " if left < 100 else " ") + number(left) if left else "")
    return str(n)


def ordinal(n: int) -> str:
    head, dash, last = number(n).rpartition("-")
    last = ORDINAL.get(last) or (last[:-1] + "ieth" if last.endswith("y") else last + "th")
    return head + dash + last


def year(n: int) -> str:
    if 2000 <= n < 2010 or n % 100 == 0:
        return number(n)
    return f"{number(n // 100)} {'oh ' if n % 100 < 10 else ''}{number(n % 100)}"


def digits(text: str) -> str:
    return " ".join(ONES[int(ch)] for ch in text if ch.isdigit())


def _int(text: str) -> int:
    return int(text.replace(",", ""))


def _money(m: re.Match) -> str:
    whole, cents = _int(m[1]), int(m[2] or 0)
    out = number(whole) + (" dollar" if whole == 1 else " dollars")
    if cents:
        out += f" and {number(cents)} cents"
    return out + (f" per {m[3]}" if m[3] else "")


HALF = r"([ap])(?:\.m\.|m\b)"      # am, pm, a.m. and p.m.


def _stop(m: re.Match) -> str:
    """"p.m." at the end of a sentence also ends the sentence."""
    return "." if m[0].endswith(".") and m.end() == len(m.string) else ""


def _hour(m: re.Match) -> str:
    return f"{number(int(m[1]))} {m[2].lower()} m{_stop(m)}"


def _clock(m: re.Match) -> str:
    h, mins, half = int(m[1]), int(m[2]), (m[3] or "").lower()
    if h > 23 or mins > 59:
        return m[0]
    if not half and h > 12:     # 16:30 is said "four thirty p m"
        h, half = h - 12, "p"
    said = number(h or 12) + (f" {'oh ' if mins < 10 else ''}{number(mins)}" if mins else "" if half else " o'clock")
    return said + (f" {half} m{_stop(m)}" if half else "")


def _date(day: str, month: str, yr: str | None) -> str:
    return f"the {ordinal(int(day))} of {MONTHS[month[:3].lower()]}" + (f" {year(int(yr))}" if yr else "")


def english(text: str) -> str:
    t = text
    t = re.sub(r"\bDW[- ]?(\d{4})[- ]?(\d{4})\b", lambda m: f"D W, {digits(m[1])}, {digits(m[2])}", t, flags=re.I)
    t = re.sub(r"\$\s?(\d[\d,]*)(?:\.(\d\d))?(?:\s?/\s?([a-z]+))?", _money, t)
    t = re.sub(r"\+?\d[\d -]{7,}\d", lambda m: digits(m[0]), t)      # phone numbers, digit by digit
    t = re.sub(r"\b(\d{1,2}):(\d\d)(?:\s?" + HALF + ")?", _clock, t, flags=re.I)
    t = re.sub(r"\b(\d{1,2})\s?" + HALF, _hour, t, flags=re.I)
    t = re.sub(r"\b(?:the )?([12]?\d|3[01])(?:st|nd|rd|th)?(?: of)? " + MONTH + r"(?:,? (20\d\d)\b)?", lambda m: _date(m[1], m[2], m[3]), t)
    t = re.sub(r"\b" + MONTH + r" ([12]?\d|3[01])(?:st|nd|rd|th)?\b(?:,? (20\d\d)\b)?", lambda m: _date(m[2], m[1], m[3]), t)
    t = re.sub(r"(\d+(?:\.\d+)?)\s?%", r"\1 percent", t)
    t = re.sub(r"\b(\d+)\s?[-–]\s?(\d+)\b", r"\1 to \2", t)
    t = re.sub(r"\b(\d+)(?:st|nd|rd|th)\b", lambda m: ordinal(int(m[1])), t)
    t = re.sub(r"\b(20[1-9]\d)\b", lambda m: year(int(m[1])), t)
    t = re.sub(r"\b(\d[\d,]*)\.(\d+)\b", lambda m: f"{number(_int(m[1]))} point {digits(m[2])}", t)
    t = re.sub(r"\b([23])D\b", lambda m: f"{ONES[int(m[1])]} D", t)
    t = re.sub(r"\b\d{1,3}(?:,\d{3})+\b|\b\d{1,9}\b", lambda m: number(_int(m[0])), t)
    return t.replace("UI/UX", "U I and U X").replace("&", "and")


def urdu(text: str) -> str:
    """The Urdu voice reads digits itself. It only needs the signs in words, in the order they are said."""
    t = re.sub(r"\bDW[- ]?(\d{4})[- ]?(\d{4})\b", lambda m: "D W " + " ".join(m[1] + m[2]), text, flags=re.I)
    t = re.sub(r"\$\s?(\d[\d,]*)", lambda m: m[1].replace(",", "") + " ڈالر", t)
    t = re.sub(r"\b0?(\d{1,2}):00\b", r"\1", t)
    return re.sub(r"(\d+)\s?%", r"\1 فیصد", t)


ARABIC = re.compile(r"[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]")


def language(text: str) -> str:
    """"ur" for a sentence written in Urdu script, also when it has English names in it; otherwise "en"."""
    return "ur" if len(ARABIC.findall(text)) > len(re.findall(r"[A-Za-z]", text)) / 2 else "en"


def aloud(text: str) -> str:
    return urdu(text) if language(text) == "ur" else english(text)


# ---------------------------------------------------------------- cutting a reply into sentences

END = re.compile(r"(?<=[.!?…۔؟])[\"'”’)\]]*\s+|\n+")
NOT_THE_END = re.compile(r"\b(?:Mr|Mrs|Ms|Dr|St|No|vs|e\.g|i\.e|approx|a\.m|p\.m)\.$", re.I)


class Sentences:
    """Takes a reply as it is being written and gives back each sentence as soon as it is complete."""

    def __init__(self):
        self.rest = ""

    def feed(self, more: str) -> list[str]:
        self.rest += more
        out, start = [], 0
        for m in END.finditer(self.rest):
            piece = self.rest[start:m.end()].strip()
            if not piece or NOT_THE_END.search(self.rest[start:m.start()]):
                continue
            out.append(piece)
            start = m.end()
        self.rest = self.rest[start:]
        return out

    def finish(self) -> list[str]:
        last, self.rest = self.rest.strip(), ""
        return [last] if last else []
