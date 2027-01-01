"""Read-only data for each dashboard screen, in the shapes the screens were designed around."""
import re
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Query

from .. import db
from ..config import get_settings
from ..deps import current_user
from ..services import agent_setup, app_live, callbacks, feed, insights, knowledge, mail_account, settings_store, visits, zones
from ..services import email as mail
from ..services.orders import money
from ..timefmt import (MONTHS, ago_label, at_local, tz, day_month, day_offset, days_ago_list, hhmm, hours_since, local, local_midnight,
                       mmss, now, today_local, when_label)

router = APIRouter(prefix="/api/screens", tags=["dashboard"])

OUTCOMES = ["Question answered", "Order taken", "Hung up early", "Call back booked", "Handed to a person"]
AREA_LABEL = {"Development": "Websites", "AI": "AI and voice agents", "Data": "Data and dashboards", "Video": "Video and audio",
              "Animation": "Animation", "Design": "Design", "More": "Retainers and more"}
AREA_COLOR = {"Development": "#B5532F", "AI": "#5E4A7A", "Data": "#38668F", "Video": "#5A6B44", "Animation": "#C99A2E",
              "Design": "#38668F", "More": "#C99A2E"}


def initials(name: str) -> str:
    return "".join(w[0] for w in (name or "?").split()[:2]).upper() or "?"


def dollars(cents: int | None) -> int:
    return int(round((cents or 0) / 100))


def pct_delta(cur: float, prev: float) -> str:
    if prev == 0:
        return "new" if cur else "steady"
    d = round((cur - prev) / prev * 100)
    return "steady" if d == 0 else ("+" if d > 0 else "−") + f"{abs(d)}%"


# ---------------------------------------------------------------- shared: navigation badges

def viewer(seen: str = "", user: dict = Depends(current_user)) -> dict:
    """The signed-in person, with the mark of the menu's data that their screen got a moment ago."""
    return user | {"seen": seen}


def nav_data(user: dict) -> dict | None:
    """What the menu and the top bar show. None when the screen has it already: its data is only seconds old then, and
    none of its counts has changed since."""
    with db.tx() as c:
        r = c.execute("""SELECT
            (SELECT count(*) FROM calls WHERE status = 'live') AS live,
            (SELECT count(*) FROM escalations WHERE status IN ('open', 'taken')) AS escalations,
            (SELECT count(*) FROM orders WHERE status IN ('New', 'Needs review')) AS orders,
            (SELECT count(*) FROM inbox_messages WHERE status = 'open') AS inbox""").fetchone()
        asking = app_live.waiting()
        mark = ".".join(map(str, [user["id"], *r.values(), *(a["ref"] for a in asking)]))
        if user.get("seen") == mark:
            return None
        minutes = _minutes(c)
        top = top_data(c, user, r, minutes)
        p = c.execute("""SELECT (SELECT count(*) FROM calls WHERE started_at > now() - interval '14 days') AS calls,
                                (SELECT count(*) FROM orders WHERE call_ref IS NOT NULL AND status <> 'Cancelled'
                                   AND created_at > now() - interval '14 days') AS phone""").fetchone()
    s = get_settings()
    agent = settings_store.get("agent")
    paused_until = agent.get("paused_until")
    paused = False
    if paused_until:
        try:
            paused = datetime.fromisoformat(paused_until) > now()
        except ValueError:
            paused = False
    fin = {"paused": paused, "until": paused_until if paused else None, "forever": bool(paused and paused_until.startswith("9999")),
           "version": agent.get("version", 1), "live": r["live"],
           "line": s.app_calls_enabled or bool(s.voice_enabled and s.twilio_phone_number)}  # set up to take real calls
    reply = top["stats"][3][1]
    # shown on the sign-in screen of this browser next time (kept in the browser, never sent to anyone)
    pulse = [str(p["calls"]), str(p["phone"]), reply]
    return {"user": {"name": user["name"], "role": user["role"], "email": user["email"], "ini": initials(user["name"])},
            "counts": r, "top": top, "pulse": pulse, "fin": fin, "minutes": minutes, "clock": _clock(), "asking": asking, "mark": mark}


def _minutes(c) -> dict:
    """The minutes Fin talked this month against the number the owner set (the meter in the sidebar)."""
    t = today_local()
    nxt = (t.replace(day=28) + timedelta(days=4)).replace(day=1)
    month0 = local_midnight(t.replace(day=1))
    used = round(c.execute("SELECT coalesce(sum(duration_sec), 0) AS s FROM calls WHERE started_at >= %s", (month0,)).fetchone()["s"] / 60)
    limit = int(settings_store.get("business", c).get("minutes_limit") or 1000)
    alert = round(limit * 0.8)
    return {"used": used, "limit": limit, "alert": alert, "pace": round(used / t.day * (nxt - t.replace(day=1)).days),
            "renews": f"{nxt.day} {MONTHS[nxt.month - 1]}", "renews_long": f"{nxt.day} {nxt.strftime('%B')}"}


def _last_week(c) -> dict:
    """The calls from Monday to Sunday and the orders they led to, ready when Monday's work starts."""
    monday = today_local() - timedelta(days=today_local().weekday())
    opens = settings_store.business_days()[0][1]
    if at_local(monday, opens) > now():
        monday -= timedelta(days=7)
    a, b = local_midnight(monday - timedelta(days=7)), local_midnight(monday)
    return c.execute("""SELECT (SELECT count(*) FROM calls WHERE status = 'ended' AND started_at >= %s AND started_at < %s) AS calls,
                               (SELECT count(*) FROM orders WHERE call_ref IS NOT NULL AND status <> 'Cancelled'
                                  AND created_at >= %s AND created_at < %s) AS orders""", (a, b, a, b)).fetchone() | {"ready": at_local(monday, opens)}


def _and(names: list[str]) -> str:
    """'Landing Page, Custom Web App and Podcast Episode Edit'"""
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]


def _times(n: int) -> str:
    return "once" if n == 1 else "twice" if n == 2 else f"{('three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten')[n - 3] if n <= 10 else n} times"


def _clock() -> dict:
    """The business's local time for the clock in the top bar (seconds since midnight, zone abbreviation)."""
    lt = local(now())
    return {"sec": lt.hour * 3600 + lt.minute * 60 + lt.second, "abbr": lt.strftime("%Z"), "tz": tz().key}


def _spark7(c, sql: str) -> list:
    """Seven daily values ending today. The SQL gets the start of the first day and returns (d date, v number) rows."""
    days = days_ago_list(7)
    got = {row["d"]: float(row["v"] or 0) for row in c.execute(sql, (local_midnight(days[0]),))}
    return [got.get(d, 0.0) for d in days]


# How many seconds Fin took to answer on a call: the average that was measured, or the average of its single replies
REPLY = """coalesce(jsonb_path_query_first(analysis, '$.reply_ms ? (@.type() == "number" && @ > 0)')::float8 / 1000,
                    (SELECT avg(x::float8) FROM jsonb_path_query(analysis, '$.lat[*] ? (@.type() == "number")') x))"""


def top_data(c, user: dict, counts: dict, minutes: dict) -> dict:
    """The top bar on every screen: today's numbers, the ticker, notifications, search and the urgent banner."""
    t0 = local_midnight(today_local())
    tz_day = "(x AT TIME ZONE '" + tz().key.replace("'", "") + "')::date"
    calls7 = _spark7(c, f"SELECT {tz_day.replace('x', 'started_at')} AS d, count(*) AS v FROM calls WHERE started_at >= %s GROUP BY 1")
    orders7 = _spark7(c, f"SELECT {tz_day.replace('x', 'created_at')} AS d, count(*) AS v FROM orders WHERE created_at >= %s AND status <> 'Cancelled' GROUP BY 1")
    booked7 = _spark7(c, f"""SELECT {tz_day.replace('x', 'o.created_at')} AS d, sum(coalesce(i.price_cents, 0)) / 100.0 AS v
                             FROM orders o JOIN order_items i ON i.order_id = o.id
                             WHERE o.created_at >= %s AND o.status <> 'Cancelled' GROUP BY 1""")
    reply7 = [round(v, 2) for v in _spark7(c, f"""SELECT {tz_day.replace('x', 'started_at')} AS d, avg(nullif({REPLY}, 0)) AS v
                                                  FROM calls WHERE started_at >= %s GROUP BY 1""")]
    known = [v for v in reply7 if v]
    reply_today = reply7[-1] or (known[-1] if known else 0)
    stats = [["Calls", str(int(calls7[-1])), calls7, "#38668F"],
             ["Orders", str(int(orders7[-1])), orders7, "#B5532F"],
             ["Booked", money(int(booked7[-1] * 100)), booked7, "#788C5D"],
             ["Avg reply", f"{reply_today:.1f} s" if reply_today else "–", [v or (known[0] if known else 0) for v in reply7], "#7A5C0E"]]

    # ticker: what is happening now, newest first
    tick = []
    for i, r in enumerate(c.execute("""SELECT analysis->'fields' AS fields, analysis->'stage' AS stage FROM calls
                                       WHERE status = 'live' ORDER BY started_at""").fetchall()):
        svc = next((f[1] for f in r["fields"] or [] if f and f[0] == "Service" and f[1]), "")
        tick.append(f"Line {i + 1} is " + (f"taking an order for a {svc}" if svc and (r["stage"] or 0) >= 2 else
                                           f"talking about a {svc}" if svc else "talking to a caller"))
    for r in c.execute(f"""SELECT outcome, topics, {REPLY} AS reply, order_number, user_id FROM calls WHERE status = 'ended' AND started_at >= %s
                           ORDER BY started_at DESC LIMIT 2""", (t0 - timedelta(days=1),)):
        rs = r["reply"]
        topic = (r["topics"] or ["a"])[0].lower()
        if r["outcome"] == "Order taken" and r["order_number"]:
            tick.append(f"Fin took order {r['order_number']} " + ("in the app" if r["user_id"] else "on the phone"))
        elif r["outcome"] == "Question answered":
            tick.append(f"Fin answered a {topic} question" + (f" in {rs:.1f} s" if rs else ""))
        else:
            tick.append(f"Last call: {r['outcome'].lower()}")
    for r in c.execute("SELECT kind, ref FROM email_log WHERE status = 'Delivered' ORDER BY created_at DESC LIMIT 1"):
        tick.append(f"{r['kind']} delivered" + (f" for {r['ref']}" if r["ref"] else ""))
    for r in c.execute("SELECT number, customer_name FROM orders ORDER BY created_at DESC LIMIT 1"):
        tick.append(f"Newest order: {r['number']} from {r['customer_name']}")
    if not tick:
        tick = ["No calls yet today"]

    # notifications from the last week; read up to users.notes_read_at
    read_at = (c.execute("SELECT notes_read_at FROM users WHERE id = %s", (user["id"],)).fetchone() or {}).get("notes_read_at")
    week = now() - timedelta(days=7)
    notes = []

    def note(k, text, at, href, cta, typ):
        notes.append({"k": k, "text": text, "at": at, "when": ago_label(at), "href": href, "cta": cta, "type": typ,
                      "day": min(2, max(0, (today_local() - local(at).date()).days)), "read": bool(read_at and at <= read_at)})

    for r in c.execute("""SELECT ref, customer_name, reason, created_at FROM escalations WHERE status IN ('open', 'taken')
                          ORDER BY created_at DESC LIMIT 5"""):
        note("esc", f"{r['customer_name']} was escalated: {r['reason'].lower()}", r["created_at"],
             "DashEscalations.dc.html?ref=" + r["ref"], "Open", 1)
    for r in c.execute("""SELECT ref, customer_name, reason, (data->>'remind_at')::timestamptz AS at FROM escalations
                          WHERE status IN ('open', 'taken') AND (data->>'remind_at')::timestamptz <= now()
                          ORDER BY 4 DESC LIMIT 3"""):
        note("esc", f"Reminder: {r['customer_name']} is still waiting ({r['reason'].lower()})", r["at"],
             "DashEscalations.dc.html?ref=" + r["ref"], "Open", 1)
    for r in c.execute("""SELECT o.number, o.customer_name, o.review_reason, o.created_at, bool_or(i.price_cents IS NULL) AS quote,
                                 array_agg(i.name ORDER BY i.position) AS items
                          FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
                          WHERE o.status = 'Needs review' AND o.created_at > %s GROUP BY o.id ORDER BY o.created_at DESC LIMIT 4""", (week,)):
        why = (r["review_reason"] or "needs a look").rstrip(".")
        names = [n for n in r["items"] if n]
        note("order", f"{r['customer_name']} asked for a quote: {_and(names)}" if r["quote"] and names else
             f"{r['customer_name']}'s order {r['number']} needs review: {why[0].lower() + why[1:]}", r["created_at"],
             "DashOrders.dc.html?order=" + r["number"], "Review", 1)
    for r in c.execute("""SELECT id, name, data, created_at FROM inbox_messages WHERE kind = 'Call back' AND status = 'open' AND created_at > %s
                          ORDER BY created_at DESC LIMIT 3""", (week,)):
        note("book", f"{r['name']} asked for a call back", r["created_at"], f"DashInbox.dc.html?m=m{r['id']}", "Open", 1)
    for r in c.execute("""SELECT kind, ref, status, attempts, created_at FROM email_log WHERE status IN ('Retrying', 'Bounced')
                          AND created_at > %s ORDER BY created_at DESC LIMIT 3""", (week,)):
        what = f"is retrying (attempt {r['attempts']} of 5)" if r["status"] == "Retrying" else "bounced"
        note("mail", f"{r['kind']}" + (f" for {r['ref']}" if r["ref"] else "") + f" {what}", r["created_at"], "DashEmails.dc.html", "See log", 2)
    account = settings_store.get(mail_account.KEY, c)
    if account.get("problem"):
        note("mail", f"Emails are waiting. {account['problem']}", datetime.fromisoformat(account["problem_at"]), "DashEmailSetup.dc.html", "Fix it", 1)
    elif account.get("address"):
        used = mail_account.sent_24h(c)
        if used >= mail_account.WARN_AT:
            nth = c.execute("""SELECT sent_at FROM email_log WHERE provider = 'gmail' AND sent_at > now() - interval '24 hours'
                               ORDER BY sent_at LIMIT 1 OFFSET %s""", (mail_account.WARN_AT - 1,)).fetchone()
            note("mail", f"{used} of about {mail_account.LIMIT} emails sent today. Customers' emails go first, emails to the team wait.",
                 nth["sent_at"], "DashEmailSetup.dc.html", "See sending", 1)
    if minutes["used"] >= minutes["alert"]:
        # from the call that crossed the mark in the sidebar's meter
        at = c.execute("""SELECT started_at FROM (SELECT started_at, sum(duration_sec) OVER (ORDER BY started_at, ref) AS total FROM calls
                                                  WHERE started_at >= %s) x WHERE round(total / 60.0) >= %s ORDER BY started_at LIMIT 1""",
                       (local_midnight(today_local().replace(day=1)), minutes["alert"])).fetchone()
        note("call", f"{minutes['used']:,} of {minutes['limit']:,} call minutes used. They start again on {minutes['renews']}.",
             at["started_at"] if at else now(), "DashAnalytics.dc.html", "See calls", 2)
    for r in c.execute("""SELECT question, asked, created_at FROM knowledge_gaps WHERE status = 'open' AND asked >= 2
                          ORDER BY asked DESC LIMIT 2"""):
        note("book", f'Fin could not answer "{r["question"]}" {_times(r["asked"])}' + (" this week" if r["created_at"] > week else ""),
             r["created_at"], "DashKnowledge.dc.html", "Add an answer", 2)
    for r in c.execute("""SELECT number, customer_name, created_at FROM orders WHERE status = 'New' AND created_at > %s
                          ORDER BY created_at DESC LIMIT 3""", (week,)):
        note("order", f"New order {r['number']} from {r['customer_name']}", r["created_at"], "DashOrders.dc.html?order=" + r["number"], "View", 2)
    last = _last_week(c)
    if last["calls"]:
        note("call", f"Weekly call summary is ready: {last['calls']} call{'s' if last['calls'] != 1 else ''}, "
             f"{last['orders']} order{'s' if last['orders'] != 1 else ''}", last["ready"], "DashAnalytics.dc.html", "View", 2)
    notes.sort(key=lambda n: n["at"], reverse=True)
    notes = notes[:12]
    for n in notes:
        n["at"] = n["at"].isoformat()

    # search palette
    open_o = c.execute("""SELECT count(*) FILTER (WHERE status NOT IN ('Delivered', 'Cancelled')) AS open,
                                 count(*) FILTER (WHERE status = 'Needs review') AS review FROM orders""").fetchone()
    waiting = c.execute("SELECT count(*) AS n FROM escalations WHERE status = 'open'").fetchone()["n"]
    pal = [
        ["Pages", "page", "Overview", "Today at a glance", "DashOverview.dc.html"],
        ["Pages", "call", "Live calls", f"{counts['live']} call{'s' if counts['live'] != 1 else ''} right now" if counts["live"] else "No calls right now", "DashLive.dc.html"],
        ["Pages", "esc", "Escalations", f"{waiting} caller{'s' if waiting != 1 else ''} waiting" if waiting else "Nobody waiting", "DashEscalations.dc.html"],
        ["Pages", "order", "Orders", f"{open_o['open']} open, {open_o['review']} to review", "DashOrders.dc.html"],
        ["Pages", "page", "Analytics", "Calls, orders and revenue", "DashAnalytics.dc.html"],
        ["Pages", "call", "Calls", "Every call Fin answered", "DashCalls.dc.html"],
        ["Pages", "mail", "Inbox", f"{counts['inbox']} open" if counts["inbox"] else "All done", "DashInbox.dc.html"],
        ["Pages", "book", "Knowledge base", "What Fin knows", "DashKnowledge.dc.html"],
        ["Pages", "order", "Catalogue", "Services and prices", "DashCatalogue.dc.html"],
        ["Pages", "act", "Agent", "Fin's voice, greeting and rules", "DashAgent.dc.html"],
        ["Pages", "page", "Website", "Headline, phone number and banner", "DashWebsite.dc.html"],
        ["Pages", "mail", "Emails", "Every email the system sent", "DashEmails.dc.html"],
        ["Pages", "page", "Settings", "Hours, alerts and team", "DashSettings.dc.html"],
    ]
    for r in c.execute("""SELECT o.number, o.customer_name, o.status, sum(i.price_cents) AS t, bool_or(i.id IS NOT NULL AND i.price_cents IS NULL) AS q
                          FROM orders o LEFT JOIN order_items i ON i.order_id = o.id GROUP BY o.id ORDER BY o.created_at DESC LIMIT 5"""):
        pal.append(["Orders", "order", f"{r['number']} · {r['customer_name']}",
                    ("Quote request" if r["q"] else money(r["t"] or 0)) + f" · {r['status']}", "DashOrders.dc.html?order=" + r["number"]])
    for r in c.execute("""SELECT ref, caller_name, caller_phone, duration_sec, outcome, status FROM calls
                          ORDER BY started_at DESC LIMIT 4"""):
        who = r["caller_name"] or r["caller_phone"]
        sub = "On a call now" if r["status"] == "live" else f"Call {r['ref']} · {mmss(r['duration_sec'])} · {r['outcome'].lower()}"
        pal.append(["Callers", "call", who, sub, "DashLive.dc.html" if r["status"] == "live" else f"DashCall.dc.html?ref={r['ref']}"])
    for r in c.execute("SELECT ref, customer_name, reason FROM escalations WHERE status IN ('open', 'taken') ORDER BY created_at LIMIT 2"):
        pal.append(["Callers", "call", r["customer_name"], f"Escalated · {r['reason'].lower()}", "DashEscalations.dc.html?ref=" + r["ref"]])
    pal += [["Actions", "pause", "Pause Fin for 30 minutes", "New calls go to a person or voicemail", "pause"],
            ["Actions", "book", "Add a knowledge base answer", "Teach Fin something new", "DashKnowledge.dc.html"],
            ["Actions", "act", "Create an order by hand", "For walk-ins and email requests", "DashOrders.dc.html?new=1"]]

    # the banner on the overview: the caller who has waited longest for a person
    banner = None
    # someone waiting on the line or for a person first; call backs already promised after
    esc = c.execute("""SELECT id, ref, rule, reason, customer_name, created_at, data->>'short' AS short, data->>'sla_sec' AS sla,
                              data->>'app_user' AS app_user
                       FROM escalations WHERE status = 'open' ORDER BY callback_promised, created_at LIMIT 1""").fetchone()
    if esc:
        others = c.execute("""SELECT customer_name, callback_promised FROM escalations WHERE status = 'open' AND id <> %s
                              ORDER BY callback_promised, created_at LIMIT 1""", (esc["id"],)).fetchone()
        cb = c.execute("""SELECT name FROM inbox_messages WHERE kind = 'Call back' AND status = 'open' ORDER BY created_at LIMIT 1""").fetchone()
        sub = (esc["short"] or esc["reason"]).rstrip(".") + "."
        if others:
            sub += f" {others['customer_name']} is also waiting for " + ("a callback." if others["callback_promised"] else "a person.")
        elif cb:
            sub += f" {cb['name']} is also waiting for a call back."
        banner = {"ref": esc["ref"], "name": esc["customer_name"], "sub": sub, "rule": esc["rule"], "short": (esc["short"] or esc["reason"]).rstrip("."),
                  "wait": int((now() - esc["created_at"]).total_seconds()), "sla": int(esc["sla"] or 1800), "app": bool(esc["app_user"])}
    return {"stats": stats, "ticker": tick[:6], "notes": notes, "palette": pal, "banner": banner, "waiting": waiting}


@router.get("/nav")
def nav(user: dict = Depends(viewer)):
    return nav_data(user)


# ---------------------------------------------------------------- orders

def _catalogue_index(c) -> dict:
    out = {}
    for s in c.execute("SELECT name, area, days FROM services").fetchall():
        out[s["name"].lower()] = s
        out[re.sub(r"\s*\(.*\)$", "", s["name"]).lower()] = s
    return out


def order_tuples(c, where: str = "status <> 'Cancelled'", params: tuple = (), limit: int = 300) -> list:
    rows = db.kept(c, f"SELECT * FROM orders WHERE {where} ORDER BY created_at DESC LIMIT %s", (*params, limit))
    ids = [r["id"] for r in rows]
    items = defaultdict(list)
    events = defaultdict(list)
    if ids:
        for it in c.execute("SELECT order_id, name, price_cents FROM order_items WHERE order_id = ANY(%s) ORDER BY order_id, position", (ids,)):
            items[it["order_id"]].append([it["name"], dollars(it["price_cents"]) if it["price_cents"] is not None else None])
        for ev in db.kept(c, """SELECT id, order_id, kind, from_status, to_status, text, actor, created_at FROM order_events
                                WHERE order_id = ANY(%s) ORDER BY created_at DESC, id DESC""", (ids,)):
            events[ev["order_id"]].append(ev)
    nums = [r["number"] for r in rows]
    refs = [r["call_ref"] for r in rows if r["call_ref"]]
    calls_by_ref = {}
    if refs:
        for cl in c.execute("""SELECT ref, duration_sec, summary, analysis->'recording' ?| ARRAY['url', 'app'] AS rec
                               FROM calls WHERE ref = ANY(%s)""", (refs,)):
            calls_by_ref[cl["ref"]] = cl
    mails = defaultdict(list)
    if nums:
        for m in db.kept(c, "SELECT ref, kind, status, created_at FROM email_log WHERE ref = ANY(%s) ORDER BY created_at DESC", (nums,)):
            mails[m["ref"]].append(m)
    out = []
    for r in rows:
        log = []
        for ev in events[r["id"]]:
            if ev["kind"] == "created":
                who = ("Fin, on a phone call" if r["source"] == "Phone" else "Website form" if r["source"] == "Website" else
                       ("Fin, on a call in the app" if r["call_ref"] else "The DeepWork app") if r["source"] == "App" else ev["actor"])
                log.append([ev["created_at"], 0, {"text": "Order created", "who": who}])
            elif ev["kind"] == "status" and ev["from_status"]:
                log.append([ev["created_at"], 2 + ev["id"], {"text": f"Moved from {ev['from_status']} to {ev['to_status']}", "who": ev["actor"]}])
            else:
                log.append([ev["created_at"], 2 + ev["id"], {"text": ev["text"], "who": ev["actor"]}])
        for m in mails[r["number"]]:
            what = {"Customer confirmation": "Confirmation", "Customer update": "Update", "Customer receipt": "Receipt"}.get(m["kind"])
            gone = m["status"] in ("Sent", "Delivered")
            if what:
                text = f"{what} emailed to the customer" if gone else f"{what} email {m['status'].lower()}"
            else:
                text = "Owner alert sent to the team" if gone else f"Owner alert {m['status'].lower()}"
            log.append([m["created_at"], 1, {"text": text, "who": "Automatic"}])
        # newest first; within one moment: what people did, then emails, then "Order created"
        log.sort(key=lambda x: (x[0], x[1]), reverse=True)
        log_out = [dict(x[2], t=(hhmm(x[0]) if day_offset(x[0]) == 0 else day_month(x[0]))) for x in log]
        when = when_label(r["created_at"], with_time=day_offset(r["created_at"]) == 0)
        out.append([r["number"], r["customer_name"], items[r["id"]], r["status"], r["source"], when, r["review_reason"],
                    hours_since(r["created_at"]), r["paid_state"], log_out,
                    {"email": r["email"] or "", "phone": r["phone"] or "", "call": r["call_ref"] or "", "due": day_month(r["due_date"]) if r["due_date"] else "",
                     "brief": r["brief"] or {}, "pay": r["payment_method"] or "",
                     "callLen": mmss(calls_by_ref[r["call_ref"]]["duration_sec"]) if r["call_ref"] in calls_by_ref else "",
                     "callSum": calls_by_ref[r["call_ref"]]["summary"] if r["call_ref"] in calls_by_ref else "",
                     "callRec": bool(r["call_ref"] in calls_by_ref and calls_by_ref[r["call_ref"]]["rec"])}])
    return out


def pipeline(c) -> tuple[dict, dict]:
    keys = ["New", "Needs review", "Confirmed", "In progress", "In review", "Delivered"]
    counts = {k: 0 for k in keys}
    vals = {k: 0 for k in keys}
    for r in c.execute("""SELECT o.status, count(DISTINCT o.id) AS n, coalesce(sum(i.price_cents), 0) AS v
                          FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
                          WHERE o.status <> 'Cancelled' AND (o.status <> 'Delivered' OR o.updated_at > now() - interval '30 days')
                          GROUP BY o.status"""):
        counts[r["status"]] = r["n"]
        vals[r["status"]] = int(r["v"])
    return counts, {k: money(v) if v else "$0" for k, v in vals.items()}


AREA_INK = {"Development": "#B5532F", "AI": "#5E4A7A", "Data": "#38668F", "Video": "#5A6B44", "Animation": "#5A6B44",
            "Design": "#38668F", "More": "#C99A2E"}


def service_marks(c) -> tuple[dict, list]:
    """Colour, letter and usual delivery time for each catalogue service, and the list for the new order form."""
    marks, pick = {}, []
    for sv in c.execute("SELECT name, area, days, price_cents, availability FROM services ORDER BY sort, id"):
        name = sv["name"]
        low = name.lower()
        letter = ("W" if sv["area"] == "Development" else "AI" if sv["area"] == "AI" else "A" if "podcast" in low
                  else "R" if "maintenance" in low or "retainer" in low else name[0].upper())
        days = ("monthly" if "maintenance" in low or "retainer" in low else "quoted" if sv["price_cents"] is None
                else f"{sv['days']} day{'s' if sv['days'] != 1 else ''}" if sv["days"] else "")
        marks[name] = [AREA_INK.get(sv["area"], "#5E5D59"), letter, days]
        if sv["availability"] != "paused":
            pick.append([name, dollars(sv["price_cents"]) if sv["price_cents"] is not None else None])
    return marks, pick


@router.get("/orders")
def orders_screen(user: dict = Depends(viewer)):
    with db.tx() as c:
        # open orders, plus the ones cancelled in the last two weeks so the team can see what happened to them
        B = order_tuples(c, "status <> 'Cancelled' OR updated_at > now() - interval '14 days'")
        counts, vals = pipeline(c)
        marks, pick = service_marks(c)
        h = c.execute("""SELECT count(DISTINCT o.id) AS n, coalesce(sum(i.price_cents), 0) AS priced
                         FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
                         WHERE o.created_at > now() - interval '14 days' AND o.status <> 'Cancelled'""").fetchone()
        quotes = c.execute("""SELECT count(*) AS n FROM orders o WHERE o.status NOT IN ('Delivered', 'Cancelled')
                              AND EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.price_cents IS NULL)""").fetchone()["n"]
        avg = c.execute("""SELECT avg(extract(epoch FROM e.created_at - o.created_at)) / 86400 AS d
                           FROM orders o JOIN order_events e ON e.order_id = o.id AND e.to_status = 'Delivered'
                           WHERE e.created_at > now() - interval '180 days'""").fetchone()["d"]
    head = (f"{h['n']} order{'s' if h['n'] != 1 else ''} in 14 days · {money(h['priced'])} priced · "
            f"{quotes} waiting for a quote")
    return {"B": B, "counts": counts, "vals": vals, "svc": marks, "catalogue": pick, "head": head,
            "avg_days": f"{float(avg):.1f} days" if avg else "not known yet", "nav": nav_data(user)}


# ---------------------------------------------------------------- calls

def call_tuple(r: dict) -> list:
    who = r["caller_name"] or (r["caller_phone"] if r["caller_phone"] not in ("", "Unknown") else "Unknown")
    lines = []
    for ln in (r["transcript"] or [])[:6]:
        if ln[1] in ("a", "u", "p"):
            lines.append([{"a": "Fin", "u": "Caller", "p": "Team"}[ln[1]], ln[2]])
        if len(lines) >= 4:
            break
    callable_ = r["caller_phone"] if len(re.sub(r"\D", "", r["caller_phone"] or "")) >= 8 else ""
    return [hhmm(r["started_at"]), "Today" if day_offset(r["started_at"]) == 0 else day_month(r["started_at"]), who, r["duration_sec"],
            r["outcome"], r["order_number"] or "", r["esc_reason"] or "", r["title"] or "Call", list(r["sentiment"] or [0, 0]),
            list(r["topics"] or []), r["summary"] or "", r["ref"], day_offset(r["started_at"]), lines,
            callable_, r["recorded"], r["escalation_ref"] or ""]


CALL_SQL = """SELECT c.*, e.reason AS esc_reason FROM calls c LEFT JOIN escalations e ON e.ref = c.escalation_ref"""


def _after_hours(dt: datetime, days: list) -> bool:
    t = local(dt)
    on, opens, closes = days[t.weekday()]
    return not (on and opens <= f"{t:%H:%M}" < closes)


def _hours_line(days: list) -> str:
    open_days = [(o, c) for on, o, c in days if on]
    if not open_days:
        return "No opening hours are set, so every call counts as after hours. "
    week = [(o, c) for on, o, c in days[:5] if on]
    if len(week) == 5 and len(set(week)) == 1:
        o, c = week[0]
        return f"The team works {o} to {c} on weekdays. "
    (o, c), _ = Counter(open_days).most_common(1)[0]
    return f"The team works {o} to {c} on most days. "


def _pts(cur: float, prev: float) -> tuple[str, str]:
    d = round(cur * 100) - round(prev * 100)
    return ("steady", "n") if d == 0 else (("+" if d > 0 else "−") + f"{abs(d)} pts", "g" if d > 0 else "n")


def _call_stats(calls: list[dict], prev: list[dict], days: int, bdays: list) -> dict:
    """The numbers for one range of the Calls screen, compared with the same stretch of time just before it."""
    def sums(cs: list[dict]) -> dict:
        n = len(cs)
        answered = sum(1 for c in cs if c["outcome"] != "Hung up early" or c["duration_sec"] >= 5)
        durs = [c["duration_sec"] for c in cs if c["duration_sec"]]
        orders = [c for c in cs if c["order_number"]]
        return {"n": n, "answered": answered, "rate": answered / n if n else 0, "durs": durs,
                "avg": int(sum(durs) / len(durs)) if durs else 0, "orders": orders, "conv": len(orders) / n if n else 0}

    cur, old = sums(calls), sums(prev)
    n = cur["n"]
    out_counts = Counter(c["outcome"] for c in calls)
    OUT = [[o, out_counts.get(o, 0)] for o in OUTCOMES]
    order_value = sum(c.get("order_cents") or 0 for c in cur["orders"])
    after = [c for c in calls if _after_hours(c["started_at"], bdays)]
    after_taken = sum(1 for c in after if c["outcome"] != "Hung up early")
    today = sum(1 for c in calls if day_offset(c["started_at"]) == 0)

    calls_d = pct_delta(n, old["n"])
    avg_d, avg_tone = "", "n"
    if old["durs"] and cur["durs"]:
        diff = cur["avg"] - old["avg"]
        avg_d, avg_tone = ("steady", "n") if diff == 0 else (("+" if diff > 0 else "−") + mmss(abs(diff)), "g" if diff < 0 else "n")
    ans_d, ans_tone = _pts(cur["rate"], old["rate"]) if old["n"] else ("steady", "n")
    conv_d, conv_tone = _pts(cur["conv"], old["conv"]) if old["n"] else ("new" if cur["orders"] else "steady", "n")
    earlier = "yesterday by this time" if days == 1 else f"the {days} days before"
    ST = [
        ["Calls", str(n), calls_d, "g" if calls_d.startswith("+") else "n", 1 if n else 0,
         f"{today} today, {n - today} earlier" if days > 1 else f"{old['n']} {earlier}"],
        ["Answered by Fin", f"{round(cur['rate'] * 100)}%", ans_d, ans_tone, cur["rate"], f"{cur['answered']} of {n} picked up"],
        ["Average length", mmss(cur["avg"]), avg_d, avg_tone, min(1, cur["avg"] / 300),
         f"shortest {mmss(min(cur['durs']) if cur['durs'] else 0)}, longest {mmss(max(cur['durs']) if cur['durs'] else 0)}"],
        ["Became orders", f"{round(cur['conv'] * 100)}%", conv_d, conv_tone, cur["conv"],
         f"{len(cur['orders'])} order{'s' if len(cur['orders']) != 1 else ''} worth {money(order_value)}"],
        ["After hours", str(len(after)), f"{round(len(after) / n * 100) if n else 0}%", "n", len(after) / n if n else 0,
         "outside opening hours"],
    ]
    grid = [[0] * 17 for _ in range(7)]
    for c in calls:
        t = local(c["started_at"])
        h = t.hour - 8
        if 0 <= h < 17:
            grid[t.weekday()][h] += 1
    if days > 7:
        weeks = days / 7
        grid = [[round(v / weeks, 1) for v in row] for row in grid]
    if not after:
        after_b, after_tail = "No calls", " came after hours."
    else:
        after_b = f"{len(after)} call{'s' if len(after) != 1 else ''}"
        after_tail = (" came after hours and Fin took all of them." if after_taken == len(after)
                      else f" came after hours and Fin took {after_taken} of them.")
    return {"OUT": OUT, "TOT": n, "ST": ST, "grid": grid, "afterB": after_b, "afterTail": after_tail}


@router.get("/calls")
def calls_screen(user: dict = Depends(viewer)):
    t0 = today_local()
    # 28 days: 14 to show, and the 14 before them to compare with
    with db.tx() as c:
        rows = db.kept(c, """SELECT c.ref, c.started_at, c.caller_name, c.caller_phone, c.user_id, c.duration_sec, c.outcome, c.title, c.topics,
                                    c.sentiment, c.summary, c.order_number, c.escalation_ref, e.reason AS esc_reason,
                                    jsonb_path_query_array(c.transcript, '$[0 to 5]') AS transcript,
                                    coalesce(c.analysis->'recording' ?| ARRAY['url', 'app'], false) AS recorded
                             FROM calls c LEFT JOIN escalations e ON e.ref = c.escalation_ref
                             WHERE c.started_at >= %s AND c.status = 'ended' ORDER BY c.started_at DESC""",
                       (local_midnight(t0 - timedelta(days=27)),))
        totals = {r["number"]: r["v"] for r in c.execute(
            "SELECT o.number, coalesce(sum(i.price_cents), 0) AS v FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.number = ANY(%s) GROUP BY o.number",
            ([r["order_number"] for r in rows if r["order_number"]],))}
    for r in rows:
        r["order_cents"] = totals.get(r["order_number"], 0)
    bdays = settings_store.business_days()
    ranges = []
    for days in (1, 7, 14):
        start = local_midnight(t0 - timedelta(days=days - 1))
        p_start, p_end = start - timedelta(days=days), now() - timedelta(days=days)
        ranges.append(_call_stats([r for r in rows if r["started_at"] >= start],
                                  [r for r in rows if p_start <= r["started_at"] < p_end], days, bdays))
    shown = [r for r in rows if day_offset(r["started_at"]) < 14]
    return {"C": [call_tuple(r) + [_after_hours(r["started_at"], bdays), bool(r["user_id"])] for r in shown], "ranges": ranges,
            "hours": _hours_line(bdays), "nav": nav_data(user)}


DEFAULT_CHECKS = [
    ["Said it is an assistant and the call is recorded", "Required in the opening line"],
    ["Checked the price list before quoting", "Catalogue lookups"],
    ["Confirmed the phone number", "Asked and got a yes"],
    ["Read the order back before placing it", "Total and payment repeated"],
    ["Gave the order reference", "Spelled out slowly"],
]


HEADLINE = {"Order taken": "ordered by phone", "Question answered": "asked a question", "Hung up early": "hung up early",
            "Call back booked": "booked a call back", "Handed to a person": "asked for a person"}


def _headline(r: dict, a: dict, name: str) -> str:
    if a.get("team_call"):
        return f"{a['team_call'].split(' ')[0]} called {name}"
    return f"{name} " + ("ordered in the app" if r["user_id"] and r["outcome"] == "Order taken" else HEADLINE.get(r["outcome"], "called"))


def _initials(name: str) -> str:
    parts = [w for w in re.split(r"\s+", name.strip()) if w[:1].isalpha()]
    return ("".join(w[0] for w in parts[:2]) or "?").upper()


def _secs(t: str) -> int:
    try:
        m, sec = str(t).split(":")[-2:]
        return int(m) * 60 + int(sec)
    except ValueError:
        return 0


def _stretch(vals: list, n: int) -> list:
    """Spread a short series evenly over n points."""
    if not vals:
        return [0.0] * n
    if len(vals) == 1:
        return [float(vals[0])] * n
    out = []
    for k in range(n):
        x = k / (n - 1) * (len(vals) - 1)
        lo = int(x)
        hi = min(lo + 1, len(vals) - 1)
        out.append(vals[lo] + (vals[hi] - vals[lo]) * (x - lo))
    return out


def _talk_share(lines: list, dur: int) -> list:
    """Roughly how much of the call was Fin, the caller, silence and a person from the team (in percent), from the transcript's
    times and line lengths."""
    speech = [ln for ln in lines if len(ln) > 2 and ln[1] in ("a", "u", "p")]
    fin = caller = team = 0.0
    for k, ln in enumerate(speech):
        a = _secs(ln[0])
        nxt = _secs(speech[k + 1][0]) if k + 1 < len(speech) else a + 15
        length = max(1.0, min(len(ln[2]) / 14, max(1, nxt - a - 1)))
        if ln[1] == "a":
            fin += length
        elif ln[1] == "p":
            team += length
        else:
            caller += length
    total = max(dur, fin + caller + team, 1)
    f, c, t = round(fin / total * 100), round(caller / total * 100), round(team / total * 100)
    return [f, c, max(0, 100 - f - c - t), t]


def _mood(sent: list) -> dict:
    sent = [int(v) for v in sent] or [0, 0]
    word = lambda v: "pleased" if v > 0 else "upset" if v < 0 else "neutral"
    a, b = sent[0], sent[-1]
    aria = (f"Mood rose from {word(a)} to {word(b)}" if b > a else f"Mood fell from {word(a)} to {word(b)}" if b < a
            else f"Mood stayed {word(b)}")
    low = min(sent)
    pts = _stretch(sent, 11)
    ys = [max(4.0, min(46.0, 25 - v * 6)) for v in pts]
    return {"end": word(b).capitalize(), "aria": aria,
            "text": f"{'Calm' if low >= 0 else 'Tense at times' if low >= -1 else 'Upset at times'}, ended {word(b)}",
            "points": " ".join(f"{k * 30},{y:.1f}" for k, y in enumerate(ys)), "endY": round(ys[-1], 1),
            "tone": "g" if b > 0 else "r" if b < 0 else "n",
            # -1 upset .. 0 neutral .. 1 pleased, one value per slice of the call
            "ribbon": [round(max(-1.0, min(1.0, v / 2)), 2) for v in _stretch(sent, 24)]}


@router.get("/call")
def call_screen(ref: str | None = Query(default=None), user: dict = Depends(viewer)):
    with db.tx() as c:
        if ref:
            r = c.execute(CALL_SQL + " WHERE c.ref = %s", (ref,)).fetchone()
        else:
            r = c.execute(CALL_SQL + " WHERE jsonb_array_length(c.transcript) > 0 ORDER BY c.started_at DESC LIMIT 1").fetchone()
            r = r or c.execute(CALL_SQL + " ORDER BY c.started_at DESC LIMIT 1").fetchone()
        if not r:
            raise HTTPException(404, "No calls yet.")
        order = None
        if r["order_number"]:
            o = c.execute("SELECT id, number, status, payment_method, created_at FROM orders WHERE number = %s", (r["order_number"],)).fetchone()
            if o:
                its = c.execute("SELECT name, price_cents FROM order_items WHERE order_id = %s ORDER BY position", (o["id"],)).fetchall()
                grouped: dict = {}
                for it in its:
                    g = grouped.setdefault(it["name"], [0, 0, False])
                    g[0] += 1
                    g[1] += it["price_cents"] or 0
                    g[2] = g[2] or it["price_cents"] is None
                order = {"number": o["number"], "status": o["status"], "pay": o["payment_method"],
                         "items": [[f"{n} × {q}", "Quote" if quote and not v else money(v)] for n, (q, v, quote) in grouped.items()],
                         "total": money(sum(i["price_cents"] or 0 for i in its)), "_created": o["created_at"]}
        # where the call sits in the list on the Calls screen (newest first)
        since = local_midnight(today_local() - timedelta(days=13))
        window = r["started_at"] >= since
        pos = c.execute("SELECT count(*) AS n FROM calls WHERE started_at > %s" + (" AND started_at >= %s" if window else ""),
                        (r["started_at"], since) if window else (r["started_at"],)).fetchone()["n"] + 1
        total = c.execute("SELECT count(*) AS n FROM calls" + (" WHERE started_at >= %s" if window else ""),
                          (since,) if window else ()).fetchone()["n"]
        prev = c.execute("SELECT ref FROM calls WHERE started_at > %s ORDER BY started_at ASC LIMIT 1", (r["started_at"],)).fetchone()
        nxt = c.execute("SELECT ref FROM calls WHERE started_at < %s ORDER BY started_at DESC LIMIT 1", (r["started_at"],)).fetchone()
        # the caller's other calls and orders, matched on the last 10 digits of the number
        digits = re.sub(r"\D", "", r["caller_phone"] or "")[-10:]
        if r["user_id"]:    # signed in to the phone app: all their calls and orders, whatever the number
            hist = c.execute("SELECT ref, started_at, duration_sec, outcome, title, order_number FROM calls WHERE user_id = %s ORDER BY started_at DESC",
                             (r["user_id"],)).fetchall()
            mine = c.execute("""SELECT o.number, o.business, o.status, coalesce(sum(i.price_cents), 0) AS v FROM orders o
                                LEFT JOIN order_items i ON i.order_id = o.id WHERE o.user_id = %s
                                GROUP BY o.id ORDER BY o.created_at DESC""", (r["user_id"],)).fetchall()
        elif len(digits) == 10:
            hist = c.execute("""SELECT ref, started_at, duration_sec, outcome, title, order_number FROM calls
                                WHERE right(regexp_replace(caller_phone, '\\D', '', 'g'), 10) = %s ORDER BY started_at DESC""",
                             (digits,)).fetchall()
            mine = c.execute("""SELECT o.number, o.business, o.status, coalesce(sum(i.price_cents), 0) AS v FROM orders o
                                LEFT JOIN order_items i ON i.order_id = o.id
                                WHERE right(regexp_replace(coalesce(o.phone, ''), '\\D', '', 'g'), 10) = %s
                                GROUP BY o.id ORDER BY o.created_at DESC""", (digits,)).fetchall()
        else:
            hist = [r]
            mine = []
        emails = c.execute("""SELECT kind, to_email, status, created_at FROM email_log WHERE ref = ANY(%s) AND created_at >= %s
                              ORDER BY created_at LIMIT 4""",
                           ([x for x in (r["order_number"], r["escalation_ref"]) if x], r["started_at"] - timedelta(minutes=1))).fetchall()
        esc = None
        if r["escalation_ref"]:
            esc = c.execute("SELECT reason, created_at FROM escalations WHERE ref = %s", (r["escalation_ref"],)).fetchone()
    a = r.get("analysis") or {}
    dur = max(1, r["duration_sec"])
    name = r["caller_name"] or "Unknown caller"
    first = name.split(" ")[0] if r["caller_name"] else "The caller"
    lines = r["transcript"] or []

    # the caller card
    order_value = {o["number"]: o["v"] for o in mine}
    spent = sum(o["v"] for o in mine if o["status"] != "Cancelled")
    business = next((o["business"] for o in mine if o["business"]), "")
    first_seen = local(min(h["started_at"] for h in hist))
    history = []
    for h in hist[:3]:
        off = day_offset(h["started_at"])
        label = "Today" if off == 0 else "Yesterday" if off == 1 else day_month(h["started_at"])
        if h["order_number"]:
            text = f" · ordered {'in the app' if r['user_id'] else 'by phone'}, {money(order_value.get(h['order_number'], 0))}"
        else:
            t = h["title"] or h["outcome"]
            text = f" · {t[:1].lower() + t[1:]}, {mmss(h['duration_sec'])}"
        history.append([label, text, h["ref"] == r["ref"]])
    caller = {"ini": _initials(name) if r["caller_name"] else "?", "name": name, "count": len(hist),
              "sub": business or (r["caller_phone"] if len(digits) == 10 else "Called from the app" if r["user_id"] else "Number hidden"),
              "spent": money(spent), "first": (MONTHS[first_seen.month - 1] if first_seen.year == local(now()).year
                                               else f"{MONTHS[first_seen.month - 1]} {first_seen.year % 100:02d}"),
              "history": history}

    # how Fin did
    checks = a.get("checks") or ([] if r["user_id"] else [[t, d, "00:00", True] for t, d in DEFAULT_CHECKS[:1]])
    passed = sum(1 for k in checks if k[3])
    score = a.get("score") or (round(passed / len(checks) * 100) if checks else None)
    conf = a.get("conf") or []
    agent = settings_store.get("agent")
    e1 = next((x.get("value") for x in agent.get("rules", []) if x.get("code") == "E1"), 0.6)
    clarity = a.get("clarity") or (round(sum(conf) / len(conf), 2) if conf else None)
    if clarity is None:
        quality = {"v": None, "title": "Clarity not measured",
                   "text": "How clear the speech was is not reported for this call." + ("" if r["user_id"] else f" The E1 hand-over starts below {e1:.2f}.")}
    else:
        quality = {"v": clarity, "title": "Speech was clear" if clarity >= e1 + 0.2 else "Speech was mostly clear" if clarity >= e1
                   else "Speech was hard to follow", "text": f"Average clarity {clarity:.2f}. The E1 hand-over starts below {e1:.2f}."}

    # what happened after the call
    after = []
    if order:
        after.append(["Order saved to the dashboard", f"{local(order['_created']):%H:%M:%S}"])
    if esc:
        after.append([f"Handed to a person: {esc['reason'].lower()}", f"{local(esc['created_at']):%H:%M:%S}"])
    for e in emails:
        st = e["status"].lower()
        if e["kind"].startswith("Owner"):
            t = "Owner alert email sent" if e["status"] in ("Sent", "Delivered") else f"Owner alert email, {st}"
        elif e["kind"] == "Customer confirmation":
            t = f"Confirmation email to {first if r['caller_name'] else 'the caller'}, {st}"
        else:
            t = f"{e['kind']} email, {st}"
        after.append([t, f"{local(e['created_at']):%H:%M:%S}"])
    if not after and r["ended_at"]:
        after.append(["Summary written for the team", f"{local(r['ended_at']):%H:%M:%S}"])
    if order:
        order.pop("_created", None)

    mood = _mood(list(r["sentiment"] or []))
    rec = a.get("recording") or {}
    return {
        "call": {"ref": r["ref"], "name": name, "first": first, "phone": r["caller_phone"], "when": when_label(r["started_at"]),
                 "duration": f"{dur // 60} min {dur % 60} s", "dur": dur, "agent": r["agent_version"], "outcome": r["outcome"],
                 "title": r["title"], "headline": _headline(r, a, name if r["caller_name"] else "A caller"),
                 "summary": r["summary"], "topics": r["topics"], "order": order, "escalation": r["escalation_ref"], "status": r["status"],
                 "newer": prev["ref"] if prev else None, "older": nxt["ref"] if nxt else None, "pos": f"Call {pos} of {total}",
                 "recording": bool(rec.get("url") or rec.get("app")), "app": bool(r["user_id"]),
                 "team": str(a.get("joined_by") or a.get("team_call") or "").split(" ")[0], "fin": not a.get("team_call"),
                 "tel": re.sub(r"[^\d+]", "", r["caller_phone"] or "") if len(digits) == 10 else ""},
        "L": lines,
        "FACTS": r["facts"] or [],
        "pins": a.get("pins") or [],
        "checks": checks,
        "score": score,
        "ribbon": a.get("ribbon") or mood["ribbon"],
        "mood": {k: v for k, v in mood.items() if k != "ribbon"},
        "conf": conf,
        "confText": f"{round(sum(conf) / len(conf) * 100)}% avg" if conf else "Not measured",
        "lat": a.get("lat") or [],
        "CH": a.get("chapters") or ([["Greeting", lines[0][0]]] if lines else []),
        "talk": a.get("talk") or _talk_share(lines, dur),
        "caller": caller,
        "quality": quality,
        "after": after,
        "notes": [[n.get("by", ""), n.get("t", ""), when_label(datetime.fromisoformat(n["at"])) if n.get("at") else ""]
                  for n in a.get("notes", [])],
        "flagged": bool(a.get("flagged")),
        "nav": nav_data(user),
    }


# ---------------------------------------------------------------- escalations

def esc_tuple(r: dict) -> list:
    d = r["data"] or {}
    open_ = r["status"] in ("open", "taken")
    wait = int((now() - r["created_at"]).total_seconds()) if open_ else None
    st = {"open": "open", "taken": "taken", "resolved": "closed"}[r["status"]]
    return [r["ref"], r["rule"], r["reason"], r["customer_name"], r["phone"], when_label(r["created_at"]), wait,
            d.get("short", r["reason"]), d.get("summary", ""), r["answered"], r["callback_promised"], d.get("order_label", "No order"),
            d.get("quote", ""), st, d.get("sla_sec", 1800), d.get("timeline", []), d.get("suggestion", ""), r["resolution"] or "",
            bool(d.get("app_user")),    # can be called in the phone app
            r["call_ref"] or "", r["order_number"] or r["call_order"] or ""]


@router.get("/escalations")
def escalations_screen(user: dict = Depends(viewer)):
    with db.tx() as c:
        rows = db.kept(c, """SELECT e.*, c.order_number AS call_order FROM escalations e LEFT JOIN calls c ON c.ref = e.call_ref
                             WHERE e.status IN ('open', 'taken') OR e.resolved_at > now() - interval '14 days'
                             ORDER BY (e.status = 'resolved'), e.created_at DESC LIMIT 100""")
        reasons = c.execute("""SELECT reason, count(*) AS n FROM escalations WHERE created_at > now() - interval '30 days'
                               GROUP BY reason ORDER BY n DESC LIMIT 5""").fetchall()
        resolved = c.execute("SELECT count(*) AS n FROM escalations WHERE resolved_at > now() - interval '14 days'").fetchone()["n"]
        typ = c.execute("""SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM resolved_at - created_at)) AS s
                           FROM escalations WHERE resolved_at > now() - interval '30 days'""").fetchone()["s"]
        gaps = c.execute("SELECT count(*) AS n FROM knowledge_gaps WHERE status = 'open'").fetchone()["n"]
    colors = ["#C2412D", "#5E4A7A", "#C99A2E", "#38668F", "#8B897F"]
    typical = "—" if typ is None else (f"{round(typ / 60)} min" if typ < 5400 else f"{round(typ / 3600)} h")
    return {"E": [esc_tuple(r) for r in rows], "REASONS": [[r["reason"], r["n"], colors[i % 5]] for i, r in enumerate(reasons)],
            "resolved14": resolved, "typical": typical, "gaps": gaps, "nav": nav_data(user)}


# ---------------------------------------------------------------- inbox

def _inbox_due(m: dict) -> list:
    d = m["data"] or {}
    if m["status"] != "open":
        return ["Done", False]
    if m["kind"] == "Call back":
        slot = d.get("slot")
        if slot:
            t = datetime.fromisoformat(slot)
            if t > now():
                return [f"Call by {hhmm(t)}" if day_offset(t) == 0 else f"Call {day_month(t)}, {hhmm(t)}", day_offset(t) == 0]
            return [f"Overdue {max(1, int((now() - t).total_seconds() // 3600))} h", True]
        age = hours_since(m["created_at"])
        return ([f"Overdue {age - 4} h", True] if age > 4 else ["Call today", True])
    age = hours_since(m["created_at"])
    if age >= 48:
        return [f"{age // 24} days old", True]
    if age >= 24:
        return ["Reply today", True]
    due = _next_start(m["created_at"])
    if due and due > now():
        return [f"Reply by {hhmm(due)}" if (local(due).date() - today_local()).days < 2 else f"Reply by {due:%a} {hhmm(due)}", False]
    return ["Reply today", False]


def _next_start(at: datetime) -> datetime | None:
    """When the team starts work again after something that came in while they were away. None when they were there."""
    days, t = settings_store.business_days(), local(at)
    on, opens, closes = days[t.weekday()]
    if on and opens <= f"{t:%H:%M}" < closes:
        return None
    for k in range(8):
        d = t.date() + timedelta(days=k)
        on, opens, _ = days[d.weekday()]
        if on and at_local(d, opens) > at:
            return at_local(d, opens)
    return None


def _inbox_people(c, messages: list[dict]) -> dict:
    """What the boxes beside the messages are made of: the senders' orders, their calls of the last weeks, and our prices."""
    keys = list({x for m in messages for x in (m["email"], m["phone"]) if x})
    numbers = [m["order_number"] for m in messages if m["order_number"]]
    users = [u for m in messages if (u := (m["data"] or {}).get("app_user"))]
    return {"orders": c.execute("""SELECT o.number, o.status, o.created_at, o.email, o.phone, coalesce(sum(i.price_cents), 0) AS v,
                                          min(i.name) AS first_item, count(i.id) AS n,
                                          coalesce(bool_or(i.id IS NOT NULL AND i.price_cents IS NULL), false) AS quote
                                   FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
                                   WHERE o.email = ANY(%s) OR o.phone = ANY(%s) OR o.number = ANY(%s)
                                   GROUP BY o.id ORDER BY o.created_at""", (keys, keys, numbers)).fetchall(),
            "calls": c.execute("""SELECT caller_phone AS phone, user_id, started_at, sentiment[array_upper(sentiment, 1)] AS mood FROM calls
                                  WHERE status = 'ended' AND started_at > now() - interval '60 days' AND array_upper(sentiment, 1) > 0
                                    AND (caller_phone = ANY(%s) OR user_id = ANY(%s::bigint[])) ORDER BY started_at DESC""", (keys, users)).fetchall(),
            "prices": {_plain(r["name"]): r["price_label"] for r in c.execute("SELECT name, price_label FROM services")}}


def _plain(service: str) -> str:
    """One form for a service's name in the price list ('Custom AI / ML Integration') and on the website ('Custom AI or ML')."""
    return re.sub(r"\s*\(.*?\)", "", service).lower().replace(" / ", " or ").removesuffix(" integration").strip()


def _inbox_ctx(m: dict, known: dict) -> list:
    """The three boxes beside a message: who this is, what they have with us or want, and what helps with the answer.
    A box: [title, big text, small text, where it leads]."""
    orders = [o for o in known["orders"] if (m["email"] and o["email"] == m["email"]) or (m["phone"] and o["phone"] == m["phone"])]
    orders = orders or [o for o in known["orders"] if o["number"] == m["order_number"]]
    user, prices = (m["data"] or {}).get("app_user"), known["prices"]
    facts = dict((k, v) for k, v in (m["facts"] or []))
    about, topic = facts.get("About") or "", re.sub(r"\s*\(E\d\)$", "", facts.get("Topic") or "")
    no_answer = (facts.get("Escalation") or "").startswith("E5") or about == "A question Fin could not answer" or bool(topic)
    fix = ["Fix for next time", "Add to knowledge", "Takes 1 minute", "DashKnowledge.dc.html"]
    if orders:
        first, total = orders[0], sum(o["v"] for o in orders)
        since = local(first["created_at"])
        today = day_offset(first["created_at"]) == 0
        rows = [["Customer since", "Today" if today else f"{MONTHS[since.month - 1]} {since.year}",
                 f"placed {first['number']}" if today and len(orders) == 1 else f"{len(orders)} order{'s' if len(orders) > 1 else ''}, {money(total)}"]]
        going = [o for o in orders if o["status"] not in ("Delivered", "Cancelled")]
        if going and going[-1]["quote"]:
            rows.append(["Order value", "Quote needed", f"{going[-1]['n']} service{'s' if going[-1]['n'] != 1 else ''}"])
        elif going:
            rows.append(["Open order", going[-1]["number"], f"{going[-1]['first_item'] or 'Project'} · {going[-1]['status']}"])
        else:
            rows.append(["Last order", orders[-1]["number"], orders[-1]["status"]])
    else:
        rows = [["First contact", "New lead", facts.get("Came from") or facts.get("Booked by") or "Website"]]
        if no_answer:
            rows.append(fix if m["kind"] == "Call back" else ["Topic", topic or "A new question", "Fin had no answer"])
        elif about == "Voicemail":
            rows.append(["Interested in", "Not said yet", "play the voicemail"])
        elif _plain(about) in prices:
            price = prices[_plain(about)]
            rows.append(["Interested in", about, "needs a quote" if price == "Quote" else price])
        elif about and about != "Wants a person":
            rows.append(["Topic", about, ""])
    if m["kind"] == "Call back":
        there = zones.of_phone(m["phone"])
        rows.append(["Time zone", *there] if there else ["Best time", facts.get("Wants") or "Within one working day", m["contact"]])
    elif no_answer:
        rows.append(fix)
    else:
        call = next((x for x in known["calls"] if (user and x["user_id"] == user) or (m["phone"] and x["phone"] == m["phone"])), None)
        rows.append(["Mood", "Pleased" if call["mood"] > 0 else "Upset" if call["mood"] < 0 else "Calm",
                     f"on the call of {day_month(call['started_at'])}"] if call else
                    ["Reply by", facts.get("Wants") or "Within one working day", m["contact"]])
    return rows[:3]


@router.get("/inbox")
def inbox_screen(user: dict = Depends(viewer)):
    with db.tx() as c:
        # open first, call backs (someone is waiting for the phone) before messages, newest first
        rows = db.kept(c, """SELECT * FROM inbox_messages WHERE status = 'open' OR handled_at > now() - interval '7 days'
                             ORDER BY (status <> 'open'), (kind <> 'Call back'), coalesce(handled_at, created_at) DESC LIMIT 200""")
        can_text = bool(get_settings().voice_enabled and get_settings().twilio_phone_number)
        known = _inbox_people(c, rows)
        M, DUE, CTX = [], {}, {}
        for m in rows:
            mid = f"m{m['id']}"
            d = m["data"] or {}
            M.append({"id": mid, "kind": m["kind"], "name": m["name"], "ini": d.get("ini") or initials(m["name"]), "contact": m["contact"],
                      "when": when_label(m["created_at"], with_time=False, plain_today=True), "body": m["body"], "facts": m["facts"] or [],
                      "replies": m["replies"] or [], "call": m["kind"] == "Call back", "done": m["status"] != "open",
                      "how": d.get("how") or "Handled", "voicemail": bool(d.get("recording")), "read": bool(d.get("read")),
                      "email": m["email"] or "", "phone": m["phone"] or "",
                      "app": bool(d.get("app_user")), "ring": bool(d.get("app_user")) and d.get("way") != "phone"})  # answered, and called, in the app
            DUE[mid] = _inbox_due(m)
            CTX[mid] = _inbox_ctx(m, known)
    return {"M": M, "DUE": DUE, "CTX": CTX, "canText": can_text, "nav": nav_data(user)}


# ---------------------------------------------------------------- knowledge

@router.get("/knowledge")
def knowledge_screen(user: dict = Depends(viewer)):
    with db.tx() as c:
        docs = c.execute("""SELECT id, title, kind, chunks, status, updated_at, updated_by FROM knowledge_docs
                            WHERE status <> 'Rejected' OR updated_at > now() - interval '1 day'
                            ORDER BY (status = 'Archived'), updated_at DESC""").fetchall()
        # open questions, and the ones answered in the last day so the team sees them land
        gaps = c.execute("""SELECT * FROM knowledge_gaps WHERE status = 'open' OR (status = 'answered' AND answered_at > now() - interval '1 day')
                            ORDER BY (status = 'answered'), asked DESC, created_at DESC LIMIT 20""").fetchall()
        answered = c.execute("SELECT count(*) AS n FROM knowledge_gaps WHERE status = 'answered'").fetchone()["n"]
        qs = db.kept(c, """SELECT content, created_at FROM chat_messages WHERE role = 'user' AND created_at > now() - interval '30 days'
                           ORDER BY id DESC LIMIT 300""")
        passages = knowledge.pieces(c)
    thr = knowledge.threshold()
    D = []
    for d in docs:
        label = ago_label(d["updated_at"]) if d["status"] != "Archived" else f"Archived {day_month(d['updated_at'])}"
        D.append([d["title"], d["kind"], str(d["chunks"]), "Uploaded today" if d["status"] == "Needs approval" and day_offset(d["updated_at"]) == 0 else label,
                  d["status"], d["id"], d["updated_by"] or "the team"])
    waiting = [d for d in docs if d["status"] == "Needs approval"]
    pending = {"id": waiting[-1]["id"], "title": waiting[-1]["title"], "by": waiting[-1]["updated_by"] or "the team"} if waiting else None
    G = [[g["question"], g["asked"], g["note"], g["suggestion"], g["id"], g["status"]] for g in gaps]
    # How well recent questions match the knowledge base (best match score per question)
    TOPICS = [("Pricing", r"price|cost|how much|\$|cheap"), ("Timelines", r"how long|time|when|fast|deliver|rush"),
              ("Services", r"do you|build|make|offer|service"), ("Payment", r"pay|advance|bank|deposit|refund"),
              ("Revisions", r"revision|change|fix"), ("Legal and NDAs", r"nda|contract|legal|privacy")]
    dist = [0] * 20
    topic_hits: dict[str, list[float]] = {t: [] for t, _ in TOPICS}
    week_start = now() - timedelta(days=7)
    week = []
    for q in qs:
        if knowledge.ACTION.search(q["content"].lower()):
            continue  # asking for a person or an order's status is not a question the documents answer
        hits = knowledge.search(q["content"], limit=1, ps=passages)
        score = hits[0][1] if hits else 0.0
        b = min(19, max(0, int((score * 100 - 20) // 4)))
        dist[b] += 1
        if q["created_at"] >= week_start:
            week.append(score)
        for t, rx in TOPICS:
            if re.search(rx, q["content"].lower()):
                topic_hits[t].append(score)
    TOP = [[t, round(sum(1 for s in v if s >= thr) / len(v) * 100) if v else None, len(v)] for t, v in topic_hits.items()]
    coverage = round(sum(1 for s in week if s >= thr) / len(week) * 100) if week else None
    return {"D": D, "GAPS": G, "TOP": TOP, "DIST": dist, "coverage": coverage, "answered": answered, "pending": pending,
            "questions": sum(dist), "threshold": thr, "nav": nav_data(user)}


# ---------------------------------------------------------------- catalogue

@router.get("/catalogue")
def catalogue_screen(user: dict = Depends(viewer)):
    with db.tx() as c:
        rows = c.execute("SELECT * FROM services ORDER BY sort, id").fetchall()
        items = db.kept(c, """SELECT i.name, i.price_cents, o.created_at, o.status FROM order_items i JOIN orders o ON o.id = i.order_id
                              WHERE o.created_at > now() - interval '90 days' ORDER BY i.id""")
    short = lambda name: re.sub(r"\s*\(.*\)$", "", name).strip().lower()  # "Short-form Reel Pack (5)" -> "short-form reel pack"
    by_name = {}
    for s in rows:
        by_name.setdefault(s["name"].lower(), s)
        by_name.setdefault(short(s["name"]), s)
    t14, t30 = now() - timedelta(days=14), now() - timedelta(days=30)
    quoted, ordered, earned = Counter(), Counter(), Counter()
    for it in items:
        s = by_name.get(it["name"].lower()) or by_name.get(short(it["name"]))
        if not s:
            continue
        if it["created_at"] >= t14:
            quoted[s["code"]] += 1  # priced for someone in an order, even if it was cancelled later
        if it["status"] != "Cancelled":
            ordered[s["code"]] += 1
            if it["created_at"] >= t30:
                earned[s["area"]] += it["price_cents"] or 0
    # [code, name, area, price, days, availability, quoted in 14 days, id, orders a month over the last 90 days]
    C = [[s["code"], s["name"], s["area"], s["price_label"], s["days"] or 0, s["availability"], quoted[s["code"]], s["id"],
          round(ordered[s["code"]] / 3, 1)] for s in rows]
    areas = list(dict.fromkeys(s["area"] for s in rows))
    E = sorted(([a, round(earned[a] / 100)] for a in areas), key=lambda x: -x[1])
    log = []
    for text, at, by in (settings_store.get("catalogue").get("log") or [])[:20]:
        try:
            log.append([text, f"{when_label(datetime.fromisoformat(at))}, {by}"])
        except ValueError:
            log.append([text, by])
    return {"C": C, "E": E, "earned": round(sum(earned.values()) / 100), "log": log, "nav": nav_data(user)}


# ---------------------------------------------------------------- agent, website, settings

@router.get("/agent")
def agent_screen(user: dict = Depends(viewer)):
    a = settings_store.get("agent")
    R = [[r["code"], r["title"], r["desc"], r["value"], r["min"], r["max"], r["step"], r["unit"], 0] for r in a.get("rules", [])]
    with db.tx() as c:
        fired = {r["rule"]: r["n"] for r in c.execute(
            "SELECT rule, count(*) AS n FROM escalations WHERE created_at > now() - interval '14 days' GROUP BY rule")}
        calls = db.kept(c, """SELECT transcript, order_number, outcome, duration_sec FROM calls
                              WHERE started_at > now() - interval '14 days' AND status = 'ended' ORDER BY id""")
        quote = {r["code"]: [r["price_label"], r["days"], r["availability"]] for r in c.execute(
            "SELECT code, price_label, days, availability FROM services WHERE code IN ('WEB-001', 'WEB-002', 'MOR-002')")}
    for r in R:
        r[8] = fired.get(r[0], 0)
    hist = [[h[0], h[3], f"{h[2]}, {agent_setup.when_long(h[1])}"] for h in a.get("version_history", []) if len(h) >= 4]
    d = a.get("draft")
    draft = None
    if d:
        draft = {"voice": d.get("voice"), "greeting": d.get("greeting"), "speed": d.get("speed"), "traits": d.get("traits"),
                 "langs": d.get("langs"), "rules": {r["code"]: r["value"] for r in d.get("rules", [])}, "by": d.get("by")}
    status, tone = agent_setup.line_status()
    return {"R": R, "voice": a.get("voice", "Warm"), "greeting": a.get("greeting", ""), "version": a.get("version", 1),
            "speed": int(a.get("speed") or 100), "traits": agent_setup.traits(a), "langs": agent_setup.langs(a), "draft": draft,
            "history": hist, "funnel": agent_setup.funnel(calls)["steps"], "calls": len(calls), "handed": sum(fired.values()),
            "quote": quote, "status": status, "tone": tone, "nav": nav_data(user)}


@router.get("/website")
def website_screen(user: dict = Depends(viewer)):
    w = settings_store.get("website")
    hist = []
    for h in w.get("history", []):
        if len(h) >= 3:
            try:
                hist.append([h[0], f"{ago_label(datetime.fromisoformat(h[2]))}, {h[1]}"])   # 'Just now, Amina Khan'
            except ValueError:
                hist.append([h[0], h[1]])
        else:
            hist.append(list(h[:2]))
    host = urlsplit(get_settings().site_url).netloc or "deepwork.example.com"
    return {"LIVE": {k: w.get(k) for k in ("hl", "sub", "tg", "bannerText")} | {"phone": settings_store.public_phone(w) or settings_store.DESIGN_PHONE},
            "sample": settings_store.DESIGN_PHONE, "hist": hist[:4], "visitors": visits.stats(), "host": host, "nav": nav_data(user)}


TEST_CALL_STALE = 150   # seconds: a test call still ringing after this long did not get through


def _phone_test(owner_phone: str) -> dict:
    """The last Settings test call: idle, ringing, answer (picked up), verified (1 pressed) or failed."""
    t = settings_store.get("phone_test") or {}
    if not t.get("at") or t.get("phone") != owner_phone:
        return {"state": "idle", "when": "", "why": ""}   # never tested, or tested on a number no longer used
    at = datetime.fromisoformat(t["at"])
    state, why = t.get("state", "idle"), t.get("why", "")
    if state in ("ringing", "answer") and (now() - at).total_seconds() > TEST_CALL_STALE:
        state, why = "failed", "Nobody pressed 1."
    ago = ago_label(at)
    when = "on " + ago if ago[0].isdigit() and not ago.endswith("ago") else ago[0].lower() + ago[1:]   # 'just now', 'on 3 Dec'
    return {"state": state, "when": when, "why": why}


@router.get("/settings")
def settings_screen(user: dict = Depends(viewer)):
    b = settings_store.get("business")
    users = db.all_rows("SELECT id, name, email, role, last_login_at FROM users ORDER BY role = 'Owner' DESC, id")
    team = [{"id": u["id"], "name": u["name"], "email": u["email"], "role": u["role"], "ini": initials(u["name"]),
             "seen": ago_label(u["last_login_at"]) if u["last_login_at"] else "Never signed in"} for u in users]
    invites = [{"email": i["email"], "role": i.get("role") or "Staff"} if isinstance(i, dict) else {"email": str(i), "role": "Staff"}
               for i in b.get("invites", [])]
    base = {"days": b.get("days") or settings_store.DEFAULT_BUSINESS["days"],
            "alerts": b.get("alerts") or settings_store.DEFAULT_BUSINESS["alerts"],
            "roles": [t["role"] for t in team], "invites": invites}
    s = get_settings()
    return {"BASE": base, "team": team, "email": {"from": s.email_from, "owner": s.owner_email, "enabled": mail.enabled()},
            "mail": mail_account.view(),
            "phone": {"enabled": s.voice_enabled, "alerts": s.phone_alerts_enabled, "number": s.twilio_phone_number,
                      "owner_phone": s.owner_phone, "test": _phone_test(s.owner_phone)},
            "me": {k: user[k] for k in ("id", "email", "name", "role")}, "nav": nav_data(user)}


# ---------------------------------------------------------------- emails

def _email_events(r: dict, enabled: bool, held: bool = False) -> list:
    """What happened to one email, oldest first: [text, time, kind] (kind picks the dot colour). `held`: emails to
    the team are waiting today, because the Google account is close to its daily limit."""
    t = lambda x: hhmm(x) if x else ""
    ev = [["Queued", t(r["created_at"]), "ok"]]
    if r["sent_at"]:
        ev.append(["Accepted by Google" if r["provider"] == "gmail" else "Sent", t(r["sent_at"]), "done" if r["provider"] == "gmail" else "ok"])
    st, err = r["status"], (r["last_error"] or "").rstrip(".")
    if st == "Delivered":
        ev.append(["Delivered to inbox", t(r["delivered_at"] or r["sent_at"]), "done"])
    elif st == "Bounced":
        ev.append([f"Rejected: {err or 'the receiving server refused it'}", t(r["failed_at"] or r["sent_at"] or r["created_at"]), "bad"])
    elif st == "Retrying":
        ev.append([f"Attempt {r['attempts']} of {mail.MAX_ATTEMPTS} failed" + (f": {err}" if err else ""), "", "warn"])
        if r["demo"]:
            ev.append(["Sample from the design, so it is never sent", "", "next"])
        elif r["next_attempt_at"] and r["next_attempt_at"] > now():
            ev.append(["Next automatic try", t(r["next_attempt_at"]), "next"])
        else:
            ev.append(["Next automatic try: any moment now", "", "next"])
    elif st == "Queued":
        ev.append(["Waiting: sending starts once an email account is connected" if not enabled else
                   "Waiting: customers' emails go first today" if held and r["kind"].startswith("Owner") else
                   f"Waiting. {err}" if err else "Waiting to send", "", "next"])
    return ev


@router.get("/emails")
def emails_screen(user: dict = Depends(viewer)):
    with db.tx() as c:
        rows = db.kept(c, """SELECT id, created_at, kind, to_email, ref, status, subject, body, cta, attempts, last_error, provider, demo,
                                    sent_at, delivered_at, failed_at, next_attempt_at FROM email_log ORDER BY created_at DESC LIMIT 200""")
    enabled, held = mail.enabled(), mail.team_held()
    R = [[f"e{r['id']}", when_label(r["created_at"]), r["kind"], r["to_email"], r["ref"] or "", r["status"], r["subject"], r["body"],
          r["cta"], r["id"], r["attempts"], r["last_error"] or "", _email_events(r, enabled, held), r["demo"]] for r in rows]
    return {"R": R, "enabled": enabled, "mail": mail_account.view(), "nav": nav_data(user)}


# ---------------------------------------------------------------- overview, mobile, analytics

def _daily(c, days: int) -> dict:
    """Per-day counts for the last `days` days (oldest first), in Pakistan time."""
    dates = days_ago_list(days)
    start = local_midnight(dates[0])
    zone = "'" + tz().key.replace("'", "") + "'"
    calls = c.execute(f"""SELECT (started_at AT TIME ZONE {zone})::date AS d, count(*) AS n, count(*) FILTER (WHERE outcome = 'Hung up early') AS missed
                          FROM calls WHERE started_at >= %s GROUP BY 1""", (start,)).fetchall()
    orders = c.execute("""SELECT o.created_at, o.source, coalesce(sum(i.price_cents), 0) AS v FROM orders o
                          LEFT JOIN order_items i ON i.order_id = o.id WHERE o.created_at >= %s AND o.status <> 'Cancelled'
                          GROUP BY o.id""", (start,)).fetchall()
    escs = c.execute(f"SELECT (created_at AT TIME ZONE {zone})::date AS d, count(*) AS n FROM escalations WHERE created_at >= %s GROUP BY 1",
                     (start,)).fetchall()
    idx = {d: i for i, d in enumerate(dates)}
    out = {"dates": dates, "calls": [0] * days, "orders": [0] * days, "booked": [0] * days, "esc": [0] * days, "missed": [0] * days,
           "phone": [0] * days, "web": [0] * days, "email": [0] * days, "app": [0] * days}
    for r in calls:
        if r["d"] in idx:
            out["calls"][idx[r["d"]]], out["missed"][idx[r["d"]]] = r["n"], r["missed"]
    for r in orders:
        i = idx.get(local(r["created_at"]).date())
        if i is not None:
            out["orders"][i] += 1
            out["booked"][i] += dollars(r["v"])
            out[{"Phone": "phone", "Website": "web", "Email": "email", "App": "app"}[r["source"]]][i] += 1
    for r in escs:
        if r["d"] in idx:
            out["esc"][idx[r["d"]]] = r["n"]
    return out


def _signed(n: int) -> str:
    return ("+" if n > 0 else "−" if n < 0 else "±") + str(abs(n))


# The calls going on, with what a list of them shows
LIVE_NOW = """SELECT ref, caller_name, caller_phone, started_at, analysis->'fields' AS fields, analysis->'intents' AS intents,
                     analysis->'stage' AS stage, analysis->'mood' AS mood
              FROM calls WHERE status = 'live' ORDER BY started_at"""


def _topic(r: dict) -> str:
    """What a call going on is about: the service Fin noted, or what the caller asked for first."""
    return next((f[1] for f in r["fields"] or [] if f and f[0] == "Service" and f[1]), "") or (r["intents"] or ["Talking to Fin"])[0]


def _mood_word(r: dict) -> tuple[str, list]:
    v = float(r["mood"] or 0)
    if v <= -0.15:
        return "Upset", ["#FBEDE9", "#9E2F1F"]
    if v > 0.4:
        return "Pleased", ["#EEF3E8", "#5A6B44"]
    return ("Curious", ["#E4EEF7", "#38668F"]) if int(r["stage"] or 0) == 1 else ("Calm", ["#EEF3E8", "#5A6B44"])


@router.get("/overview")
def overview_screen(user: dict = Depends(viewer)):
    with db.tx() as c:
        d = _daily(c, 14)
        open_esc = c.execute("""SELECT customer_name, reason, created_at, ref, phone, callback_promised, data->>'short' AS short FROM escalations
                                WHERE status IN ('open', 'taken') ORDER BY created_at""").fetchall()
        today0 = local_midnight(today_local())
        calls_today = c.execute(f"""SELECT started_at, outcome, duration_sec, summary, title, {REPLY} AS reply FROM calls
                                    WHERE started_at >= %s ORDER BY started_at""", (today0,)).fetchall()
        orders_today = c.execute("""SELECT o.number, o.created_at, o.customer_name, o.status, o.source, o.review_reason, coalesce(sum(i.price_cents), 0) AS v,
                                           count(i.id) AS n_items, bool_or(i.price_cents IS NULL) AS quote
                                    FROM orders o LEFT JOIN order_items i ON i.order_id = o.id WHERE o.created_at >= %s GROUP BY o.id ORDER BY o.created_at""", (today0,)).fetchall()
        esc_today = c.execute("SELECT created_at, customer_name, reason, data->>'short' AS short FROM escalations WHERE created_at >= %s ORDER BY created_at",
                              (today0,)).fetchall()
        live = c.execute(LIVE_NOW).fetchall()
        last_end = c.execute("SELECT ended_at FROM calls WHERE status = 'ended' AND ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT 4").fetchall()
        month0 = local_midnight(today_local().replace(day=1))
        mix_rows = c.execute("""SELECT coalesce(s.area, 'More') AS area, sum(i.price_cents) AS v FROM order_items i
                                JOIN orders o ON o.id = i.order_id
                                LEFT JOIN services s ON lower(s.name) = lower(i.name) OR lower(regexp_replace(s.name, '\\s*\\(.*\\)$', '')) = lower(i.name)
                                WHERE o.created_at >= %s AND o.status <> 'Cancelled' AND i.price_cents IS NOT NULL
                                GROUP BY 1 ORDER BY 2 DESC""", (month0,)).fetchall()
        review_n = c.execute("SELECT count(*) AS n, coalesce(max(v), 0) AS big, bool_or(q) AS quote FROM (SELECT o.id, sum(i.price_cents) AS v, bool_or(i.price_cents IS NULL) AS q FROM orders o LEFT JOIN order_items i ON i.order_id = o.id WHERE o.status IN ('New', 'Needs review') GROUP BY o.id) x").fetchone()
        promised = c.execute("""SELECT id, name, phone, body, coalesce((data->>'slot')::timestamptz, created_at) AS at FROM inbox_messages
                                 WHERE status = 'open' AND kind = 'Call back' ORDER BY at LIMIT 10""").fetchall()
        failing = c.execute("""SELECT status, kind, ref, to_email, attempts FROM email_log WHERE status IN ('Retrying', 'Bounced')
                               AND created_at > now() - interval '3 days' ORDER BY created_at DESC LIMIT 1""").fetchone()
        base = feed.rows(c)

    n_calls, n_orders = d["calls"][-1], d["orders"][-1]
    missed = d["missed"][-1]
    by = Counter(o["source"] for o in orders_today)
    booked = d["booked"][-1]
    avg_order = round(booked / n_orders) if n_orders else 0
    oldest = open_esc[0]["created_at"] if open_esc else None
    wait_txt = ("oldest for " + (f"{hours_since(oldest)} h" if hours_since(oldest) >= 1 else f"{int((now() - oldest).total_seconds() // 60)} min")) if oldest else "nobody waiting"
    avg_booked = sum(d["booked"][:-1]) / 13 if any(d["booked"][:-1]) else 0
    K = [
        {"label": "Calls today", "v": n_calls, "unit": f"answered {n_calls - missed} · missed {missed}", "d": _signed(n_calls - d["calls"][-2]),
         "tone": "g" if n_calls >= d["calls"][-2] else "n", "s": d["calls"], "foot": f"avg {round(sum(d['calls']) / 14)} a day"},
        {"label": "Orders today", "v": n_orders, "unit": f"{by.get('Phone', 0)} by phone · " + (f"{by['App']} in the app · " if by.get("App") else "") +
         f"{by.get('Website', 0) + by.get('Email', 0)} on the web",
         "d": _signed(n_orders - d["orders"][-2]), "tone": "g" if n_orders > d["orders"][-2] else "n", "s": d["orders"], "foot": f"{sum(d['orders'])} in 14 days"},
        {"label": "Booked today", "v": booked, "money": True, "unit": f"avg ${avg_order:,} an order", "d": pct_delta(booked, avg_booked),
         "tone": "g" if booked >= avg_booked else "n", "s": d["booked"], "foot": f"best ${max(d['booked']):,}"},
        {"label": "Waiting on you", "v": len(open_esc), "unit": wait_txt, "d": "Urgent" if open_esc else "Clear", "tone": "r" if open_esc else "g",
         "s": d["esc"], "foot": f"usually {min(d['esc'])} or {max(1, round(sum(d['esc']) / 14))}"},
    ]
    hourly = [0] * 24
    EV = []
    for r in calls_today:
        t = local(r["started_at"])
        hourly[t.hour] += 1
        missed_call = r["outcome"] == "Hung up early"
        EV.append({"h": round(t.hour + t.minute / 60, 2), "k": "call", "t": f"{t:%H:%M}",
                   "title": "Call missed" if missed_call else f"Call answered, {mmss(r['duration_sec'])}", "sub": r["summary"] or r["title"]})
    for r in orders_today:
        t = local(r["created_at"])
        if r["status"] == "Needs review" and r["quote"]:
            title, sub = f"{r['customer_name']} asked for a quote", f"{r['n_items']} services. Needs a custom price."
        elif r["status"] == "Needs review":
            title, sub = f"{r['customer_name']}, {money(r['v'])} flagged", r["review_reason"]
        else:
            title = f"{r['customer_name']} ordered " + {"Phone": "by phone", "App": "in the app"}.get(r["source"], "online") + f", {money(r['v'])}"
            sub = f"{r['number']}."
        EV.append({"h": round(t.hour + t.minute / 60, 2), "k": "order", "t": f"{t:%H:%M}", "title": title, "sub": sub})
    for r in esc_today:
        t = local(r["created_at"])
        EV.append({"h": round(t.hour + t.minute / 60, 2), "k": "esc", "t": f"{t:%H:%M}", "title": f"{r['customer_name']} escalated",
                   "sub": r["short"] or r["reason"]})
    EV.sort(key=lambda e: e["h"])
    t = local(now())
    nowh = round(t.hour + t.minute / 60, 3)
    lines = []
    for i, r in enumerate(live[:4]):
        mood, colours = _mood_word(r)
        lines.append({"n": i + 1, "caller": r["caller_name"] or r["caller_phone"], "topic": _topic(r), "stage": min(3, int(r["stage"] or 0)),
                      "start": int((now() - r["started_at"]).total_seconds()), "mood": mood, "mc": colours})
    ends = [hhmm(r["ended_at"]) for r in last_end]
    while len(lines) < 5:
        n = len(lines) + 1
        if n == 5:
            lines.append({"n": 5, "idle": "Free · backup line"})
        else:
            e = ends.pop(0) if ends else None
            lines.append({"n": n, "idle": f"Free since {e}" if e else "Free"})
    b = settings_store.get("business")
    goal = int(b.get("monthly_goal", 25000))
    rev = sum(dollars(r["v"]) for r in mix_rows)
    MX = [[AREA_LABEL.get(r["area"], r["area"]), dollars(r["v"]), AREA_COLOR.get(r["area"], "#5E5D59")] for r in mix_rows[:5]]
    TD = _to_call(open_esc, [x for x in promised if day_offset(x["at"]) >= 0])
    if review_n["n"]:
        TD.append({"title": f"Review {review_n['n']} order{'s' if review_n['n'] > 1 else ''}", "sub": ("Includes a " + money(review_n["big"]) + " order" + (" and a quote request" if review_n["quote"] else "")),
                   "tag": "Before 9:00", "tc": ["#F2EFE8", "#5E5D59"], "href": "DashOrders.dc.html", "m": 0.3, "mc": "#B5B2A7"})
    if failing:
        TD.append({"title": "Fix a " + failing["status"].lower() + " email", "sub": f"{'Owner alert' if failing['kind'].startswith('Owner') else failing['kind']} for {failing['ref'] or failing['to_email']}, " +
                   (f"attempt {failing['attempts']} of {mail.MAX_ATTEMPTS}" if failing["status"] == "Retrying" else "the address did not take it"),
                   "tag": "Low", "tc": ["#F2EFE8", "#5E5D59"], "href": "DashEmails.dc.html", "m": 0.6, "mc": "#B5B2A7"})
    head = _overview_head(user, n_calls, booked, len([e for e in open_esc if e["ref"]]), review_n["n"], hourly, calls_today, live, rev, goal)
    return {"K": K, "hourly": hourly, "nowH": nowh, "EV": EV, "L": lines, "goal": goal, "rev": rev, "MX": MX, "base": base, "TD": TD,
            "dates": [day_month(x) for x in d["dates"]], "head": head, "latest": _latest_orders(), "nav": nav_data(user)}


def _to_call(waiting: list[dict], booked: list[dict]) -> list:
    """The people on today's list, each of them once: who waits for a person first, then who was promised a call back."""
    out, met = [], set()

    def again(name: str, number: str | None) -> bool:
        who = {name.lower(), re.sub(r"\D", "", number or "")[-9:]} - {"", "unknown", "unknown caller", callbacks.ANON.lower()}
        seen = bool(who & met)
        met.update(who)
        return seen

    for e in sorted(waiting, key=lambda x: x["callback_promised"]):
        if len(out) < 2 and not again(e["customer_name"], e["phone"]):
            about, h = (e["short"] or e["reason"]).split(". ")[0].rstrip("."), hours_since(e["created_at"])
            out.append({"title": f"Call back {e['customer_name']}", "sub": about + (f", waiting {h} h" if h else ""),
                        "href": "DashEscalations.dc.html?ref=" + e["ref"]}
                       | ({"tag": "Today", "tc": ["#FBF3DF", "#7A5C0E"], "m": 0.55, "mc": "#C99A2E"} if e["callback_promised"] else
                          {"tag": "Urgent", "tc": ["#FBEDE9", "#9E2F1F"], "m": 0.92, "mc": "#C2412D"}))
    for m in booked:
        if len(out) < 3 and not again(m["name"], m["phone"]):
            out.append({"title": f"Call back {m['name']}", "sub": feed.clip(re.split(r"(?<=[.?!])\s", m["body"].strip())[0].rstrip("."), 70), "tag": "Today", "tc": ["#FBF3DF", "#7A5C0E"],
                        "href": f"DashInbox.dc.html?m=m{m['id']}", "m": 0.55, "mc": "#C99A2E"})
    return out


def _latest_orders() -> list:
    out = []
    with db.tx() as c:
        rows = c.execute("""SELECT o.number, o.customer_name, o.status, o.source, string_agg(i.name, ', ' ORDER BY i.position) AS svc,
                                   coalesce(sum(i.price_cents), 0) AS v, bool_or(i.price_cents IS NULL) AS quote
                            FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
                            WHERE o.status <> 'Cancelled' GROUP BY o.id ORDER BY o.created_at DESC LIMIT 5""").fetchall()
        total = c.execute("SELECT count(*) AS n FROM orders WHERE status <> 'Cancelled'").fetchone()["n"]
    for r in rows:
        tot = ("Quote" if not r["v"] else money(r["v"]) + "+") if r["quote"] else money(r["v"])
        out.append([r["customer_name"], r["number"], r["svc"] or "", r["status"], tot, r["source"]])
    return {"rows": out, "total": total}


def _overview_head(user: dict, n_calls: int, booked: int, waiting: int, review: int, hourly: list, calls_today: list, live: list,
                   rev: int, goal: int) -> dict:
    """The sentences at the top of the overview and in its panels."""
    t = local(now())
    part = "morning" if 5 <= t.hour < 12 else "afternoon" if 12 <= t.hour < 17 else "evening"
    shift = "night" if t.hour >= 22 or t.hour < 5 else part
    first = (user.get("name") or "").split(" ")[0] or "there"
    days = settings_store.business_days()
    on, opens, closes = days[t.weekday()]
    hm = f"{t:%H:%M}"
    when = ("today" if on and opens <= hm < closes else "before work starts" if on and hm < opens else "before work starts tomorrow")
    busiest = max(range(24), key=lambda h: hourly[h]) if any(hourly) else None
    replies = [r["reply"] for r in calls_today if r["reply"]]
    answered = [r for r in calls_today if r["outcome"] != "Hung up early"]
    if not calls_today:
        reply_note = "No calls yet today"
    elif replies and len(answered) == len(calls_today):
        reply_note = f"Fin answered every call in under {max(1, -(-int(max(replies) * 10) // 10))} s"
    else:
        reply_note = f"Fin answered {len(answered)} of {len(calls_today)} calls"
    agent = settings_store.get("agent")
    paused = False
    if agent.get("paused_until"):
        try:
            paused = datetime.fromisoformat(agent["paused_until"]) > now()
        except ValueError:
            paused = False
    avg_reply = (sum(replies) / len(replies)) if replies else None
    month0 = today_local().replace(day=1)
    prev0 = (month0 - timedelta(days=1)).replace(day=1)
    elapsed = now() - local_midnight(month0)
    with db.tx() as c:
        last = c.execute("""SELECT coalesce(sum(i.price_cents), 0) AS v FROM orders o JOIN order_items i ON i.order_id = o.id
                            WHERE o.status <> 'Cancelled' AND o.created_at >= %s AND o.created_at < %s""",
                         (local_midnight(prev0), local_midnight(prev0) + elapsed)).fetchone()["v"]
    nxt_month = (month0 + timedelta(days=32)).replace(day=1)
    month_days = (nxt_month - month0).days
    vs = pct_delta(rev, dollars(last))
    return {
        "date": f"{t:%A} {t.day} {t:%B} · {shift} shift",
        "hello": f"Good {part}, {first}",
        "lead": f"Fin took {n_calls} call{'s' if n_calls != 1 else ''} today and booked {money(booked * 100)}. ",
        "waiting": (f"{waiting} caller{'s are' if waiting != 1 else ' is'} waiting for you" if waiting else "Nobody is waiting for you"),
        "tail": (f", and {review} order{'s need' if review != 1 else ' needs'} a look {when}." if review else ", and every order has been looked at."),
        "reviewBtn": f"Review {review} order{'s' if review != 1 else ''}" if review else "See orders",
        "callBtn": f"Call back the waiting {waiting}" if waiting else "See escalations",
        "now": f"Now {hm}",
        "busiest": f"{busiest:02d}:00" if busiest is not None else "",
        "busiestN": f" with {hourly[busiest]} call{'s' if hourly[busiest] != 1 else ''}" if busiest is not None else "",
        "quiet": f"Quiet hours shaded, {closes} to {opens}" if on else "Closed today, so the whole day is shaded",
        "open": [int(x[:2]) + int(x[3:]) / 60 for x in (opens, closes)] if on else None,
        "replyNote": reply_note,
        "finTitle": "Fin is paused" if paused else "Fin is answering",
        "finSub": f"{min(len(live), 5)} of 5 lines busy" + (f" · replies in {avg_reply:.1f} s" if avg_reply else ""),
        "monthRange": ("1 to " if t.day > 1 else "") + f"{t.day} {MONTHS[t.month - 1]}",
        "goalText": f"of ${goal / 1000:g}k goal" if goal >= 1000 else f"of ${goal} goal",
        "vs": vs, "vsTail": f" on {prev0:%B} at this point" if vs not in ("new", "steady") else f" compared with {prev0:%B} at this point",
        "pace": round(t.day / month_days * 100, 1),
    }


@router.get("/mobile")
def mobile_screen(user: dict = Depends(viewer)):
    with db.tx() as c:
        d = _daily(c, 2)
        open_orders = c.execute("SELECT count(*) FILTER (WHERE status NOT IN ('Delivered', 'Cancelled')) AS open, count(*) FILTER (WHERE status = 'Needs review') AS review FROM orders").fetchone()
        esc = c.execute("SELECT count(*) AS n, count(*) FILTER (WHERE callback_promised) AS cb FROM escalations WHERE status IN ('open', 'taken')").fetchone()
        today0 = local_midnight(today_local())
        recent = c.execute("""SELECT o.number, o.customer_name, o.status, o.created_at, coalesce(sum(i.price_cents), 0) AS v, bool_or(i.price_cents IS NULL) AS q
                              FROM orders o LEFT JOIN order_items i ON i.order_id = o.id WHERE o.status IN ('New', 'Needs review')
                              GROUP BY o.id ORDER BY o.created_at DESC LIMIT 4""").fetchall()
        live = c.execute(LIVE_NOW + " LIMIT 1").fetchone()
        by = c.execute("""SELECT count(*) FILTER (WHERE source = 'Phone') AS phone, count(*) FILTER (WHERE source = 'App') AS app
                          FROM orders WHERE created_at >= %s AND status <> 'Cancelled'""", (today0,)).fetchone()
    missed = d["missed"][-1]
    kpis = [
        {"l": "Orders today", "v": str(d["orders"][-1]), "s": f"{by['phone']} by phone" + (f", {by['app']} in the app" if by["app"] else ""), "href": "DashOrders.dc.html"},
        {"l": "Open orders", "v": str(open_orders["open"]), "s": f"{open_orders['review']} need review", "warn": open_orders["review"] > 0, "href": "DashOrders.dc.html"},
        {"l": "Calls today", "v": str(d["calls"][-1]), "s": f"{d['calls'][-1] - missed} answered", "good": True, "href": "DashCalls.dc.html"},
        {"l": "Waiting on you", "v": str(esc["n"]), "s": f"{esc['cb']} callback owed" if esc["cb"] else ("nobody waiting" if not esc["n"] else "needs a person"),
         "bad": esc["n"] > 0, "href": "DashEscalations.dc.html"},
    ]
    orders = [[r["customer_name"], r["status"], hhmm(r["created_at"]) if day_offset(r["created_at"]) == 0 else day_month(r["created_at"]),
               ("Quote" if not r["v"] else money(r["v"]) + "+") if r["q"] else money(r["v"]), r["number"]] for r in recent]
    lv = None
    if live:
        lv = {"caller": live["caller_name"] or live["caller_phone"], "topic": _topic(live), "secs": int((now() - live["started_at"]).total_seconds()), "ref": live["ref"]}
    t = local(now())
    part = "morning" if 5 <= t.hour < 12 else "afternoon" if 12 <= t.hour < 17 else "evening"
    with db.tx() as c:
        n_live = c.execute("SELECT count(*) AS n FROM calls WHERE status = 'live'").fetchone()["n"]
    return {"kpis": kpis, "orders": orders, "live": lv, "hello": f"Good {part}, " + ((user.get("name") or "").split(" ")[0] or "there"),
            "day": f"{t:%A}", "lines": {"live": n_live, "free": max(0, 5 - n_live)}, "nav": nav_data(user)}


def _tone(delta: str, up_is_good: bool = True) -> str:
    """'g' (green) when a change is good news, 'n' (grey) otherwise."""
    if delta == "new":
        return "g"
    if delta[:1] not in "+−":
        return "n"
    return "g" if (delta[:1] == "+") == up_is_good else "n"


def _range(c, days: int, calls: list[dict]) -> dict:
    d = _daily(c, days * 2)
    cur = {k: v[days:] for k, v in d.items()}
    prev = {k: v[:days] for k, v in d.items()}
    start, start_prev = local_midnight(cur["dates"][0]), local_midnight(prev["dates"][0])
    now_calls = [r for r in calls if r["started_at"] >= start]
    old_calls = [r for r in calls if start_prev <= r["started_at"] < start]
    idx = {x: i for i, x in enumerate(cur["dates"])}
    per_day = [[] for _ in range(days)]
    for r in now_calls:
        i = idx.get(local(r["started_at"]).date())
        if i is not None:
            per_day[i].append(r)
    total, ordT, booked = len(now_calls), sum(cur["orders"]), sum(cur["booked"])

    def handed(rs):
        return round(sum(1 for r in rs if r["outcome"] == "Handed to a person") / len(rs) * 100) if rs else 0

    def typical(rs):  # the middle value of each call's average reply time
        v = sorted(r["reply"] for r in rs if r["reply"])
        return v[len(v) // 2] if v else None

    hp, hpp = handed(now_calls), handed(old_calls)
    d_handed = "steady" if hp == hpp else ("−" if hp < hpp else "+") + f"{abs(hp - hpp)} pts"
    rep, rep_prev = typical(now_calls), typical(old_calls)
    reply_days, last = [], rep or 0
    for x in per_day:
        t = typical(x)
        last = t if t is not None else last
        reply_days.append(round(last, 2))
    if rep is not None and rep_prev is not None and abs(rep - rep_prev) >= 0.1:
        d_reply = f"−{rep_prev - rep:.1f} s" if rep < rep_prev else f"+{rep - rep_prev:.1f} s"
    else:
        d_reply = "steady"
    d_calls, d_orders = pct_delta(total, len(old_calls)), pct_delta(ordT, sum(prev["orders"]))
    d_booked = pct_delta(booked, sum(prev["booked"]))
    kpi = [["Calls", str(total), d_calls, _tone(d_calls), cur["calls"], "#38668F"],
           ["Orders", str(ordT), d_orders, _tone(d_orders), cur["orders"], "#B5532F"],
           ["Booked", f"${booked:,}", d_booked, _tone(d_booked), cur["booked"], "#5A6B44"],
           ["Handed to a person", f"{hp}%", d_handed, _tone(d_handed, up_is_good=False), [handed(x) for x in per_day], "#C2412D"],
           ["Typical reply", f"{rep:.1f} s" if rep else "–", d_reply, _tone(d_reply, up_is_good=False), reply_days, "#7A5C0E"]]

    # From call to order
    answered = [r for r in now_calls if not (r["outcome"] == "Hung up early" and (r["duration_sec"] or 0) < 5)]
    asked = [r for r in answered if insights.asked_about_service(r)]
    from_calls = sum(1 for r in asked if r["order_number"])
    by_fin = sum(1 for r in asked if r["order_number"] and r["outcome"] != "Handed to a person")
    F = [["Calls", total], ["Fin answered", len(answered)], ["Asked about a service", len(asked)], ["Became an order", from_calls]]

    # Where orders come from
    src = {r["source"]: r for r in c.execute("""
        SELECT o.source, count(DISTINCT o.id) AS n, coalesce(sum(i.price_cents), 0) AS v FROM orders o
          LEFT JOIN order_items i ON i.order_id = o.id
         WHERE o.created_at >= %s AND o.status <> 'Cancelled' GROUP BY o.source""", (start,)).fetchall()}
    SR = [[label, src[k]["n"] if k in src else 0, dollars(src[k]["v"]) if k in src else 0, col]
          for k, label, col in (("Phone", "Phone, through Fin", "#B5532F"), ("App", "The DeepWork app", "#5E4A7A"), ("Website", "Website form", "#38668F"),
                                ("Email", "Email", "#C99A2E")) if k != "App" or k in src]
    avg = {k: dollars(r["v"]) / r["n"] for k, r in src.items() if r["n"]}
    if not avg:
        src_note = "No orders in this period yet."
    elif len(avg) == 1:
        k = next(iter(avg))
        src_note = f"Every order came {({'Phone': 'by phone', 'Website': 'through the website', 'Email': 'by email', 'App': 'through the app'})[k]}: ${round(avg[k]):,} each on average."
    else:
        k = max(avg, key=avg.get)
        src_note = f"{k} orders are worth the most on average: ${round(avg[k]):,} each."

    # What Fin is worth
    minutes = sum(r["duration_sec"] or 0 for r in now_calls) / 60
    cost = round(minutes * float(settings_store.get("business").get("cost_per_minute", 0.12)), 2)
    phone_booked = dollars(src["Phone"]["v"]) if "Phone" in src else 0
    bdays = settings_store.business_days()
    gaps = {r["q"] for r in c.execute("SELECT lower(rtrim(question, '?')) AS q FROM knowledge_gaps WHERE status = 'open'").fetchall()}
    return {
        "calls": cur["calls"], "orders": cur["orders"], "prev": prev["orders"], "booked": cur["booked"],
        "labels": [f"{x.day} {MONTHS[x.month - 1]}" for x in cur["dates"]], "label": f"last {days} days",
        "total": total, "ordT": ordT, "bookedSum": booked, "kpi": kpi,
        "F": F, "FN": insights.funnel_notes(now_calls, answered, asked, by_fin),
        "SR": SR, "srcNote": src_note,
        "phoneBooked": phone_booked, "cost": cost, "perCall": f"${cost / total:.2f}" if total else "$0.00",
        "roi": f"{round(phone_booked / cost):,}×" if cost else "–",
        "hours": f"{minutes / 60:.1f} h", "after": sum(1 for r in now_calls if r["order_number"] and _after_hours(r["started_at"], bdays)),
        "TQ": [q + [q[0].lower().rstrip("?") in gaps] for q in insights.top_questions(now_calls, old_calls)],  # red: Fin can not answer it yet
    }


@router.get("/analytics")
def analytics_screen(user: dict = Depends(viewer)):
    with db.tx() as c:
        calls = db.kept(c, f"""SELECT id, outcome, duration_sec, order_number, started_at, transcript, {REPLY} AS reply FROM calls
                               WHERE started_at >= %s ORDER BY started_at""", (local_midnight(days_ago_list(60)[0]),))
        R = {str(n): _range(c, n, calls) for n in (7, 14, 30)}
    return {"R": R, "nav": nav_data(user)}


# ---------------------------------------------------------------- live calls

STAGE_SUB = ["greeting", "questions", "ordering", "read-back", "done"]


def _live_hints(a: dict, fields: dict) -> list[str]:
    """Suggested whispers for the owner, from what Fin has and has not got yet."""
    out = []
    if fields.get("Service") and not fields.get("Extras"):
        out.append("Offer a second service that goes with it")
    if not fields.get("Name"):
        out.append("Ask for their name")
    if fields.get("Service") and not fields.get("Payment"):
        out.append("Explain half now, half on delivery")
    if a.get("mood", 0) < -0.2:
        out.append("Apologise and offer a call back from me")
    out += ["Ask for a deadline", "Mention 2 revision rounds"]
    return out[:3]


@router.get("/live")
def live_screen(user: dict = Depends(viewer)):
    with db.tx() as c:
        live = db.kept(c, """SELECT ref, caller_name, caller_phone, started_at, channel, transcript, analysis FROM calls
                             WHERE status = 'live' ORDER BY started_at""")
        last = c.execute("SELECT ended_at FROM calls WHERE status = 'ended' AND ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT 3").fetchall()
        t0 = local_midnight(today_local())
        today = c.execute("""SELECT count(*) AS calls, count(*) FILTER (WHERE outcome = 'Handed to a person') AS handed
                             FROM calls WHERE started_at >= %s""", (t0,)).fetchone()
        booked = c.execute("""SELECT coalesce(sum(i.price_cents), 0) AS t FROM orders o JOIN order_items i ON i.order_id = o.id
                              WHERE o.created_at >= %s AND o.status <> 'Cancelled'""", (t0,)).fetchone()["t"]
        # the middle one of the last seven days
        typical = c.execute(f"""SELECT reply FROM (SELECT reply, row_number() OVER (ORDER BY reply) AS k, count(*) OVER () AS n
                                FROM (SELECT {REPLY} AS reply FROM calls WHERE started_at >= %s) a WHERE reply > 0) b
                                WHERE k = n / 2 + 1""", (t0 - timedelta(days=6),)).fetchone()
        waiting = c.execute("SELECT count(*) AS n FROM busy_callbacks WHERE status IN ('waiting', 'calling')").fetchone()["n"]
    calls = []
    for i, r in enumerate(live):
        a = r["analysis"] or {}
        fields = {f[0]: f[1] for f in a.get("fields", []) if f}
        team = str(a.get("joined_by") or a.get("team_call") or "Team").split(" ")[0]
        script = [[{"a": "Fin", "u": "Caller", "p": team}[t[1]], t[2]] for t in (r["transcript"] or []) if t[1] in ("a", "u", "p") and t[2]]
        who = r["caller_name"] or r["caller_phone"]
        asking = a.get("asking")
        calls.append({
            "id": r["ref"], "line": i + 1, "caller": who, "phone": r["caller_phone"],
            "ini": initials(r["caller_name"]) if r["caller_name"] else "?",
            "topic": fields.get("Service") or ((a.get("intents") or ["Talking to Fin"])[0]),
            "secs": int((now() - r["started_at"]).total_seconds()), "stage": int(a.get("stage", 0)),
            "sub": f"{team} rang them in the app" if a.get("team_call") else "asking for a person" if asking else
                   (fields.get("Service") or ("Fin rang them back" if a.get("callback") == "busy" else "New caller"))
                   + " · " + STAGE_SUB[min(4, int(a.get("stage", 0)))],
            "script": script[-8:], "intents": a.get("intents", []),
            "fields": [[k, fields.get(k, "")] for k in ("Service", "Extras", "Name", "Phone", "Payment")],
            "total": a.get("total", "$0"), "mood": float(a.get("mood", 0)),
            "whispers": [w.get("t", "") for w in a.get("whispers", [])][-2:], "taken": bool(a.get("taken_by")), "by": a.get("taken_by") or "",
            # a call in the phone app: its sound can be followed, and it is taken over in the browser
            "app": r["channel"] == "app", "here": r["ref"] in app_live.LIVE,
            "asking": max(0, int((datetime.fromisoformat(asking["since"]) - now()).total_seconds()) + asking["secs"]) if asking else None,
            "hints": _live_hints(a, fields)})
    free = [f"Last call ended {hhmm(r['ended_at'])}" for r in last]
    s = get_settings()
    return {"calls": calls, "free": free, "waiting": waiting, "phone_line": bool(s.voice_enabled and s.twilio_phone_number),
            "today": [[str(today["calls"]), "calls"], [f"{typical['reply']:.1f} s" if typical else "–", "typical reply"],
                      [str(today["handed"]), "handed to you"], [money(booked), "booked by phone and web"]],
            "nav": nav_data(user)}
