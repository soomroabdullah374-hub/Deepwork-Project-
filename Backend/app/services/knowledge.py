"""The knowledge base: documents Fin answers from, a small keyword search over them, and unanswered questions."""
import math
import re

from psycopg import Connection

from .. import db

STOP = set("""a an and are as at be but by can could do does for from have how i if in is it its me my of on or our please
should so that the their them then there this to us was we what when where which who why will with would you your
yours hi hello hey tell about any some much many get got just like want need know""".split())


def words(text: str) -> list[str]:
    return [w for w in re.findall(r"[a-z0-9$]+", text.lower()) if w not in STOP and len(w) > 1]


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


def live_docs(conn: Connection | None = None) -> list[dict]:
    sql = "SELECT id, title, kind, body FROM knowledge_docs WHERE status = 'Live' ORDER BY id"
    return conn.execute(sql).fetchall() if conn else db.all_rows(sql)


def search(question: str, limit: int = 3) -> list[list]:
    """Rank the pieces of live documents against a question. Returns [[doc title, score 0..1, text], ...]."""
    q = set(words(question))
    if not q:
        return []
    docs = live_docs()
    pieces = [(d["title"], c, set(words(c))) for d in docs for c in chunks(d["body"])]
    if not pieces:
        return []
    n = len(pieces)
    df = {t: sum(1 for _, _, ws in pieces if t in ws) for t in q}
    idf = {t: math.log(1 + n / (1 + df[t])) for t in q}
    total = sum(idf.values()) or 1
    scored = []
    for title, text, ws in pieces:
        hit = sum(idf[t] for t in q if t in ws or any(w.startswith(t) or t.startswith(w) for w in ws if len(w) > 3 and len(t) > 3))
        if hit:
            scored.append([title, round(min(0.99, hit / total), 2), text])
    scored.sort(key=lambda x: -x[1])
    seen, out = set(), []
    for s in scored:
        if s[2] not in seen:
            seen.add(s[2])
            out.append(s)
        if len(out) >= limit:
            break
    return out


def record_gap(question: str, note: str = "Asked on the website chat") -> None:
    """Count a question Fin could not answer, so the team can add the answer."""
    question = question.strip()[:300]
    if not question:
        return
    with db.tx() as c:
        row = c.execute("SELECT id FROM knowledge_gaps WHERE status = 'open' AND lower(question) = lower(%s)", (question,)).fetchone()
        if row:
            c.execute("UPDATE knowledge_gaps SET asked = asked + 1, note = %s WHERE id = %s", (note, row["id"]))
        else:
            c.execute("INSERT INTO knowledge_gaps (question, asked, note) VALUES (%s, 1, %s)", (question, note))
