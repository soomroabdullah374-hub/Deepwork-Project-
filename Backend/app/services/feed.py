"""The Overview's "As it happens" list: the lines that are busy this moment, then the newest calls, orders, hand-overs,
emails to customers and questions in the chats."""
from ..timefmt import day_month, day_offset, hhmm, mmss, now
from .orders import money

# the colours of the round icons: [background, icon]
BLUE, ORANGE, AMBER, RED, GREEN = (["#E4EEF7", "#38668F"], ["#FBEDE6", "#8A3E22"], ["#FBF3DF", "#7A5C0E"],
                                   ["#FBEDE9", "#9E2F1F"], ["#EEF3E8", "#5A6B44"])
STAGE_2 = "Fin is taking the details"
DRAFT = {2: STAGE_2, 3: "Waiting for the caller to confirm", 4: "The caller confirmed it"}
FROM = {"Price list": "the price list", "Services FAQ": "the FAQ", "Website FAQs": "the FAQ", "Payment policy": "the payment policy",
        "Company profile": "the company profile"}
EMAIL = {"Customer call back": "Call back email", "Reply to customer": "Reply"}


def clip(text: str, longest: int) -> str:
    """One line of somebody's text, cut between two words."""
    text = " ".join(text.split())
    return text if len(text) <= longest else text[:longest].rsplit(" ", 1)[0].rstrip(" ,.;:") + "…"


def quoted(text: str) -> str:
    """Somebody's words inside a sentence of ours. The two invisible marks keep a line in Urdu from turning ours around."""
    return f'"\u2068{clip(text, 64)}\u2069"'


def _who(name: str | None, phone: str | None) -> str:
    return name or (phone if phone and phone != "Unknown" else "an unknown number")


def _lines(c) -> list:
    """What is happening on the lines now."""
    out = []
    for n, r in enumerate(c.execute("""SELECT analysis->'fields' AS fields, analysis->'stage' AS stage, analysis->>'total' AS total,
                                              analysis->>'joined_by' AS person, caller_name, caller_phone,
                                              jsonb_path_query_array(transcript, '$[last-5 to last]') AS said
                                       FROM calls WHERE status = 'live' ORDER BY started_at LIMIT 3"""), 1):
        service = next((f[1] for f in r["fields"] or [] if f and f[0] == "Service" and f[1]), "")
        stage, said = int(r["stage"] or 0), [t for t in r["said"] or [] if len(t) > 2 and t[1] in ("a", "u") and t[2]]
        asked = next((k for k in reversed(range(len(said))) if said[k][1] == "u"), None)
        if r["person"]:
            out.append(["call", f"{r['person']} is talking on line {n}", f"With {_who(r['caller_name'], r['caller_phone'])}", *BLUE])
        elif service and stage >= 2:
            total = f", {r['total']}" if r["total"] and r["total"] != "$0" else ""
            out.append(["order", f"Line {n} started a draft: {service}{total}", DRAFT.get(stage, STAGE_2), *ORANGE])
        elif asked is not None:
            words = said[asked][2]
            answer = next((t[2] for t in said[asked + 1:]), "")
            out.append(["call", f"Line {n} {'asked' if words.rstrip().endswith(('?', '؟')) else 'said'} {quoted(words)}",
                        f"Fin: {quoted(answer)}" if answer else "Fin is answering", *BLUE])
        else:
            out.append(["call", f"Line {n} just picked up", "Fin is saying hello", *BLUE])
    return out


def _calls(c) -> list:
    return [[r["started_at"], "call", f"Call from {_who(r['caller_name'], r['caller_phone'])} " + ("missed" if r["outcome"] == "Hung up early" else "answered"),
             f"{mmss(r['duration_sec'])} · {(r['title'] or '').lower()}", *BLUE]
            for r in c.execute("""SELECT started_at, caller_name, caller_phone, outcome, duration_sec, title FROM calls
                                  WHERE status = 'ended' ORDER BY started_at DESC LIMIT 5""")]


def _orders(c) -> list:
    out = []
    for r in c.execute("""SELECT o.number, o.created_at, o.customer_name, o.status, o.source, o.review_reason, coalesce(sum(i.price_cents), 0) AS v,
                                 count(i.id) AS n_items FROM orders o LEFT JOIN order_items i ON i.order_id = o.id
                          GROUP BY o.id ORDER BY o.created_at DESC LIMIT 5"""):
        if r["status"] != "Needs review":
            via = {"Phone": "by phone", "Website": "on the website", "App": "in the app"}.get(r["source"], "by email")
            out.append([r["created_at"], "order", f"{r['customer_name']} ordered {via}", f"{money(r['v'])} · {r['number']}", *ORANGE])
        elif r["review_reason"].startswith("Includes"):   # a service that has no fixed price
            out.append([r["created_at"], "order", f"Quote request from {r['customer_name']}",
                        f"{r['number']} · {r['n_items']} service{'s' if r['n_items'] != 1 else ''}", *AMBER])
        else:
            out.append([r["created_at"], "order", f"{money(r['v'])} order flagged for review", f"{r['number']} · {r['customer_name']}", *AMBER])
    return out


def _escalations(c) -> list:
    return [[r["created_at"], "esc", f"{r['customer_name']} escalated" + (" as an angry caller" if r["reason"] == "Angry caller" else f": {r['reason'].lower()}"),
             (r["order_label"] or "").split(" · ")[0] or r["rule"], *RED]
            for r in c.execute("""SELECT created_at, customer_name, reason, rule, data->>'order_label' AS order_label FROM escalations
                                  ORDER BY created_at DESC LIMIT 3""")]


def _emails(c) -> list:
    """Emails that reached customers. An account at Google only tells us that it took them, so those are "sent"."""
    out = []
    for r in c.execute("""SELECT m.kind, m.ref, m.status, m.to_email, coalesce(m.delivered_at, m.sent_at, m.created_at) AS at,
                                 coalesce(o.customer_name, nullif(u.name, '')) AS name
                          FROM email_log m LEFT JOIN orders o ON o.number = m.ref LEFT JOIN app_users u ON u.id = m.user_id
                          WHERE m.status IN ('Sent', 'Delivered') AND (m.kind LIKE 'Customer%' OR m.kind = 'Reply to customer')
                          ORDER BY m.created_at DESC LIMIT 3"""):
        what = EMAIL.get(r["kind"]) or r["kind"].removeprefix("Customer ").capitalize()
        out.append([r["at"], "mail", f"{what} {r['status'].lower()}" + (f" for {r['ref']}" if (r["ref"] or "").startswith("DW-") else ""),
                    f"To {r['name'] or r['to_email']}", *GREEN])
    return out


def _chats(c) -> list:
    """Questions that were typed to Fin, on the website and in the app."""
    out = []
    for r in c.execute("""SELECT a.created_at, a.extra, s.user_id IS NOT NULL AS app,
                                 (SELECT q.content FROM chat_messages q WHERE q.session_id = a.session_id AND q.role = 'user' AND q.id < a.id
                                  ORDER BY q.id DESC LIMIT 1) AS question
                          FROM chat_messages a JOIN chat_sessions s ON s.id = a.session_id
                          WHERE a.role = 'assistant' AND a.source IN ('model', 'rules') AND a.extra->'person' IS NULL
                          ORDER BY a.id DESC LIMIT 3"""):
        x, where = r["extra"] or {}, "Chat in the app" if r["app"] else "Website chat"
        if not r["question"]:
            continue
        if x.get("open"):
            out.append([r["created_at"], "ok", f"Fin could not answer {quoted(r['question'])}", f"{where} · a new knowledge gap", *AMBER])
        else:
            src = x.get("src")
            out.append([r["created_at"], "ok", f"Fin answered {quoted(r['question'])}" + (f" from {FROM.get(src, src)}" if src else ""),
                        where + (f" · {x['ms'] / 1000:.1f} s" if x.get("ms") else ""), *GREEN])
    return out


def rows(c) -> list:
    """[icon, text, small text, when, background, icon colour], newest first: five, or six while somebody is on a line."""
    lines = [[*x[:3], "now", *x[3:]] for x in _lines(c)]
    past = sorted(_calls(c) + _orders(c) + _escalations(c) + _emails(c) + _chats(c), key=lambda x: x[0], reverse=True)
    for at, *x in past[:(6 if lines else 5) - len(lines)]:
        when = "now" if (now() - at).total_seconds() < 60 else hhmm(at) if day_offset(at) == 0 else day_month(at)
        lines.append([*x[:3], when, *x[3:]])
    return lines
