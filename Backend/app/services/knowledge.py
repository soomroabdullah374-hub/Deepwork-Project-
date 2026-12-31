"""The knowledge base: documents Fin answers from, a small keyword search over them, and unanswered questions."""
import math
import re

from psycopg import Connection

from .. import db

STOP = set("""a an and are as at be but by can could do does for from have how i if in is it its me my of on or our please
should so that the their them then there this to us was we what when where which who why will with would you your
yours hi hello hey tell about any some much many get got just like want need know guys offer offers provide provides
really kindly currently also still here ok okay thanks thank yes sure maybe possible able very more most other else such
same been being did done has had am were these those than into out up again ever every all both each only not now don
doesn didn isn aren wasn won ll ve re give gives gave make makes made take takes took send sent help helps use used using
see look talk tell told say said ask asked go going come coming put keep let try later soon""".split())

# Phrases that stand for a word the documents use: "how much" asks for a price, "how long" for a number of days.
PHRASES = [(re.compile(r"\bhow much\b"), " price "), (re.compile(r"\bhow long\b"), " days "),
           (re.compile(r"\bmoney back\b"), " refund ")]
PRICE_LIST = "Price list"

# Urdu, for documents and questions in Urdu script: small words that say nothing about the subject, and letters that are
# typed in more than one way
URDU = re.compile(r"[\u0600-\u06ff]")
QUOTES_URDU = re.compile(r"[^\u0600-\u06ff]*[a-z][.:!?]\s", re.I)     # an English sentence first: "Asked for a person: ..."
STOP |= set("""کیا ہے ہیں ہوں ہو تھا تھی تھے گا گی گے کا کی کے کو سے میں پر تک نے اور یا بھی ہی تو کہ جو یہ وہ اس ان آپ اپ ہم مجھے مجھ میرا میری میرے آپکا
آپکی آپکے ہمیں ہمارا ہماری ہمارے کر کرتے کرتی کرتا کرنا کرنے کریں کیسے کون کب کہاں کوئی کچھ ایک نہیں ہوتا ہوتی ہوتے سکتے سکتا سکتی چاہیے چاہتا چاہتی چاہتے
جی ہاں اگر لیے لئے ساتھ والا والی والے بتائیں السلام علیکم وعلیکم سلام شکریہ براہ مہربانی پلیز""".split())
LETTERS = str.maketrans({"ي": "ی", "ى": "ی", "ئ": "ی", "ك": "ک", "ه": "ہ", "ة": "ہ", "ۃ": "ہ", "ۀ": "ہ", "ۂ": "ہ", "ھ": "ہ", "أ": "ا", "إ": "ا", "آ": "ا", "ؤ": "و", "ۓ": "ے",
                         "ـ": "", **{chr(c): "" for c in range(0x064B, 0x0653)}, **{chr(0x06F0 + d): str(d) for d in range(10)}, **{chr(0x0660 + d): str(d) for d in range(10)}})
STOP |= {w.translate(LETTERS) for w in STOP if URDU.search(w)}


# Words a caller uses for something the documents say another way. A question word also matches its alternatives.
SAME = [
    {"revision", "revisions", "change", "changes", "rounds", "edits"},
    {"price", "prices", "pricing", "cost", "costs", "charge", "fee", "fees", "rate", "rates"},
    {"refund", "refunds", "refundable", "money"},
    {"pay", "paid", "payment", "payments", "advance", "deposit", "transfer"},
    {"rush", "urgent", "quick", "quickly", "fast", "faster", "asap"},
    {"nda", "ndas", "confidential", "confidentiality"},
    {"host", "hosts", "hosting", "server", "servers"},
    {"own", "owns", "owner", "ownership", "belong", "belongs", "rights"},
    {"office", "studio", "located", "location", "address", "visit"},
    {"app", "apps", "application", "applications"},
    {"store", "stores", "shop", "shops", "online", "commerce", "ecommerce"},
    {"mobile", "phone", "phones"},
    {"reel", "reels", "shorts", "instagram", "tiktok"},
]

# Requests to do something (a person, a call back, an order's status) rather than questions about the business.
ACTION = re.compile(r"\b(person|human|someone|manager)\b|talk to|call me|call ?back|\border|\btrack|\bdw-")
SYNONYMS: dict[str, set[str]] = {}
for _group in SAME:
    for _w in _group:
        SYNONYMS.setdefault(_w, set()).update(_group - {_w})


def words(text: str) -> list[str]:
    t = text.lower().translate(LETTERS)
    for rx, sub in PHRASES:
        t = rx.sub(sub, t)
    return [w for w in re.findall(r"[a-z0-9$]+|[\u0621-\u064a\u066e-\u06d3]+", t) if w not in STOP and len(w) > 1]


def chunks(body: str) -> list[str]:
    """Split a document into answerable pieces: one per line or bullet, short headings dropped."""
    out = []
    for line in body.split("\n"):
        line = line.strip(" -•\t")
        if len(line) >= 25:
            out.append(line)
    return out


def chunk_count(body: str) -> int:
    return max(1, len(chunks(body)))


def _all(sql: str, conn: Connection | None) -> list[dict]:
    if conn:
        return db.kept(conn, sql)
    with db.tx() as c:
        return db.kept(c, sql)


def live_docs(conn: Connection | None = None) -> list[dict]:
    return _all("SELECT id, title, kind, body FROM knowledge_docs WHERE status = 'Live' ORDER BY id", conn)


def price_lines(conn: Connection | None = None) -> list[str]:
    """The price list as passages, one per service, so price questions match it like any document."""
    out = []
    for s in _all("SELECT name, price_label, days, availability FROM services ORDER BY sort, id", conn):
        line = f"{s['name']}: {s['price_label']}" + (f", about {s['days']} working days" if s["days"] else "")
        out.append(line + (" (paused: not taking new orders right now)." if s["availability"] == "paused" else "."))
    return out


def _words_of(passage: str) -> set:
    ws = set(words(passage))
    if any(w.startswith("$") for w in ws):  # an amount answers "how much"
        ws.add("price")
    return ws


def pieces(conn: Connection | None = None) -> list[tuple[str, str, set, set]]:
    """Every passage Fin can answer from: (source title, text, its words, the title's words)."""
    out = []
    for d in live_docs(conn):
        tw = set(words(d["title"]))
        out += [(d["title"], c, _words_of(c), tw) for c in chunks(d["body"])]
    tw = set(words(PRICE_LIST))
    return out + [(PRICE_LIST, line, _words_of(line), tw) for line in price_lines(conn)]


def _has(t: str, ws: set) -> bool:
    """The word itself, or a longer or shorter form of it ("refund" and "refundable", but not "word" and "wordpress")."""
    return t in ws or (len(t) > 3 and any(len(w) > 3 and abs(len(w) - len(t)) <= 4 and (w.startswith(t) or t.startswith(w))
                                          for w in ws))


def found(t: str, ws: set, tw: set) -> float:
    """How well a passage covers one word of the question: fully when it has the word, less when it only has
    another word for it, and half when only the document's title has it."""
    if _has(t, ws):
        return 1.0
    alt = SYNONYMS.get(t, set())
    if alt & ws:
        return 0.75
    return 0.5 if _has(t, tw) or alt & tw else 0.0


def search(question: str, limit: int = 3, ps: list | None = None) -> list[list]:
    """Rank the passages of live documents and the price list (`ps`, when the caller has them already) against a question.
    Returns [[source title, score 0..1, text], ...]. A word that nothing Fin knows contains (say "Flutter")
    halves the score: the question is probably about something the documents do not cover."""
    q = set(words(question))
    if not q:
        return []
    ps = pieces() if ps is None else ps
    if not ps:
        return []
    n = len(ps)
    df = {t: sum(1 for _, _, ws, tw in ps if found(t, ws, tw)) for t in q}
    idf = {t: math.log(1 + n / (1 + df[t])) for t in q}
    total = sum(idf.values()) or 1
    damp = 0.5 ** min(2, sum(1 for t in q if not df[t]))
    scored = []
    for title, text, ws, tw in ps:
        hit = sum(idf[t] * found(t, ws, tw) for t in q)
        if hit:
            scored.append([title, round(min(0.99, hit / total * damp), 2), text])
    scored.sort(key=lambda x: (-x[1], len(x[2])))  # on a tie, the shorter, more focused passage first
    seen, out = set(), []
    for s in scored:
        if s[2] not in seen:
            seen.add(s[2])
            out.append(s)
        if len(out) >= limit:
            break
    return out


DEFAULT_THRESHOLD = 0.35


def threshold() -> float:
    """The match score below which Fin hands a knowledge question to a person (set on the Knowledge base screen)."""
    from . import settings_store
    try:
        v = float(settings_store.get("knowledge").get("threshold", DEFAULT_THRESHOLD))
    except (TypeError, ValueError):
        v = DEFAULT_THRESHOLD
    return min(0.6, max(0.2, v))


def best_match(*questions: str) -> float:
    """How well the knowledge base covers a question (the best passage score, 0..1), trying each wording given."""
    best = 0.0
    for q in questions:
        hits = search(q, 1) if q and q.strip() else []
        if hits:
            best = max(best, hits[0][1])
    return best


PHONE = re.compile(r"\+?\d(?:[ ()./-]{0,3}\d){9,}")        # ten digits or more, so no dates and prices
CONTACT = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+|" + PHONE.pattern)


def _as_listed(question: str) -> str:
    """The team's list says what was asked, not who asked: an address or a number in the question is left out."""
    return CONTACT.sub("…", question).strip()[:300]


def forget_questions(c, asked: list[str]) -> None:
    """Take questions off the list that nobody else has asked, in the words of someone who wants to be deleted."""
    c.execute("DELETE FROM knowledge_gaps WHERE status = 'open' AND asked = 1 AND lower(question) = ANY(%s)", ([_as_listed(q).lower() for q in asked],))


def record_gap(question: str, note: str = "Asked on the website chat") -> None:
    """Count a question Fin could not answer, so the team can add the answer."""
    question = _as_listed(question)
    if not question:
        return
    with db.tx() as c:
        row = c.execute("SELECT id FROM knowledge_gaps WHERE status = 'open' AND lower(question) = lower(%s)", (question,)).fetchone()
        if row:
            c.execute("UPDATE knowledge_gaps SET asked = asked + 1, note = %s WHERE id = %s", (note, row["id"]))
        else:
            c.execute("INSERT INTO knowledge_gaps (question, asked, note) VALUES (%s, 1, %s)", (question, note))
