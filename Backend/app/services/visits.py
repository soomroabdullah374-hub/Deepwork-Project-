"""Website visits for the Visitors panel on the dashboard's Website screen.

Each page of the website reports one page view: when it opened, that it is still open (every 30 seconds while the
tab is visible), how much of the page the visitor has seen and any tap on a call button (it opens the get-the-app dialog). Visitors are a random id
kept in their browser, so the numbers count people without knowing who they are.
"""
import re

from .. import db
from ..config import get_settings

# The website's pages, by path. Anything else (old links, made-up paths) is not counted.
PAGES = [("/", "Home"), ("/services", "Services"), ("/pricing", "Pricing"), ("/work", "Work"), ("/contact", "Contact"),
         ("/about", "About"), ("/start-a-project", "Start a project"), ("/track-order", "Track order"), ("/callback", "Call back"),
         ("/get-app", "Get the app"), ("/privacy", "Privacy"), ("/terms", "Terms")]
DEFAULT_ROWS = ["Home", "Services", "Pricing", "Work", "Contact"]   # shown, at zero, on a day with no visits yet
BOTS = re.compile(r"bot|crawl|spider|slurp|preview|lighthouse|pagespeed|monitor", re.I)
ON_SITE_SECONDS = 75     # the page reports every 30 seconds; two missed reports and the visitor has left
MAX_CALLS = 20
KEEP_DAYS = 400


def page_name(path: str) -> str | None:
    path = (path or "").split("?")[0].split("#")[0].rstrip("/") or "/"
    for base, name in PAGES:
        if path == base or (base != "/" and path.startswith(base + "/")):
            return name
    return None


def record(view: str, visitor: str, path: str, depth: int, call: bool, user_agent: str = "") -> bool:
    """Save or update one page view. False when it is not counted (a bot, or a path that is not a page)."""
    name = page_name(path)
    if not name or BOTS.search(user_agent or ""):
        return False
    path = (path.split("?")[0].split("#")[0].rstrip("/") or "/")[:200]
    db.run("""INSERT INTO site_visits (view_id, visitor_id, page, path, depth, calls)
              VALUES (%s, %s, %s, %s, %s, %s)
              ON CONFLICT (view_id) DO UPDATE
                 SET last_seen_at = now(),
                     depth = GREATEST(site_visits.depth, EXCLUDED.depth),
                     calls = LEAST(%s, site_visits.calls + EXCLUDED.calls)
               WHERE site_visits.visitor_id = EXCLUDED.visitor_id
                 AND site_visits.started_at > now() - interval '1 day'""",
           (view, visitor, name, path, max(0, min(100, depth)), 1 if call else 0, MAX_CALLS))
    return True


def stats() -> dict:
    """People on the site now, people today, visitors a minute for the last 30 minutes, and today's top pages."""
    tz = get_settings().timezone
    today = "date_trunc('day', now() AT TIME ZONE %(tz)s) AT TIME ZONE %(tz)s"
    head = db.one_row(f"""
        SELECT (SELECT count(DISTINCT visitor_id) FROM site_visits
                 WHERE last_seen_at > now() - make_interval(secs => %(live)s)) AS now,
               (SELECT count(DISTINCT visitor_id) FROM site_visits WHERE started_at >= {today}) AS today""",
                      {"tz": tz, "live": ON_SITE_SECONDS})
    # Minute 0 is the current minute. A visitor counts in a minute when their page was open at any point of it.
    bars = db.all_rows("""
        SELECT m.i, count(DISTINCT v.visitor_id) AS n
          FROM generate_series(29, 0, -1) AS m(i)
          LEFT JOIN site_visits v
            ON v.last_seen_at > now() - interval '31 minutes'
           AND v.last_seen_at >= date_trunc('minute', now()) - m.i * interval '1 minute'
           AND v.started_at < date_trunc('minute', now()) - (m.i - 1) * interval '1 minute'
         GROUP BY m.i
         ORDER BY m.i DESC""")
    rows = db.all_rows(f"""
        SELECT page, count(DISTINCT visitor_id) AS visits, sum(calls)::int AS calls, round(avg(depth))::int AS depth
          FROM site_visits
         WHERE started_at >= {today}
         GROUP BY page
         ORDER BY visits DESC, page
         LIMIT 5""", {"tz": tz})
    pages = [[r["page"], r["visits"], r["calls"], r["depth"]] for r in rows]
    for name in DEFAULT_ROWS:
        if len(pages) >= 5:
            break
        if name not in [p[0] for p in pages]:
            pages.append([name, 0, 0, 0])
    return {"now": head["now"], "today": head["today"], "bars": [b["n"] for b in bars], "pages": pages}


def prune() -> int:
    return db.run("DELETE FROM site_visits WHERE started_at < now() - make_interval(days => %s)", (KEEP_DAYS,))
