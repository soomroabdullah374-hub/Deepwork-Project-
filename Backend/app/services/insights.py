"""What the Analytics screen says about calls: the questions callers ask, and plain-words notes on the call funnel.

Questions are found in what the caller says (their first two turns, and any turn that is a question), grouped
under one short wording each, so "how much for a website" and "what does a site cost?" count as the same question.
"""
import re
from collections import Counter

ASKING = re.compile(r"\?|^(how|what|when|where|which|who|why|do|does|did|can|could|is|are|will|would|should)\b|"
                    r"\b(ask(ing)? about|wondering|want(ed)? to know|tell me|question)\b", re.I)

# What the caller wants a price for, in the words the question uses
THINGS = [(r"landing page", "a landing page"), (r"online store|e-?commerce|web ?shop|\bshop\b", "an online store"),
          (r"web ?site|\bsite\b", "a website"), (r"chat ?bot", "a chatbot"), (r"voice agent|phone agent", "a voice agent"),
          (r"dashboard", "a dashboard"), (r"mobile app|\bapp\b", "an app"), (r"logo animation", "a logo animation"),
          (r"\blogo\b|brand", "a logo"), (r"podcast", "podcast editing"), (r"video", "video editing"), (r"animat", "an animation"),
          (r"\bseo\b|google", "SEO"), (r"ui|ux|design", "a design")]
THINGS = [(re.compile(p, re.I), t) for p, t in THINGS]

# [pattern, question, topic for the funnel note]; the first match in a turn wins, each question counts once a call
QUESTIONS = [
    (r"\b(where('s| is)|status of|update on|late|delay\w*)\b.*\border\b|\bmy order\b|\bdw-\d{4}-\d{4}\b", "Where is my order?", "an existing order"),
    (r"\bndas?\b|non-?disclosure|confidential", "Do you sign NDAs?", "NDAs"),
    (r"\brefund", "Can I get a refund?", "refunds"),
    (r"\bdiscount|cheaper|\bdeal\b|lower (the )?price", "Can I get a discount?", "discounts"),
    (r"\brevision|changes? after|redo\b", "Do you do revisions?", "revisions"),
    (r"\b(how much|price[sd]?|pricing|cost|charge|quote|budget|rates?|fee)\b", None, "prices"),   # worded with the thing
    (r"\b(how long|timelines?|how soon|how quick|turnaround|deadline|ready by|when (can|will|could) (you|it|i))\b|\brush\b",
     "How long does it take?", "delivery times"),
    (r"\b(pay|payment|paying|bank|card|transfer|invoice|advance|deposit|installments?)\b", "How do I pay?", "payment"),
    (r"\b(open|opening|hours|closed|weekends?|sundays?|saturdays?)\b", "When are you open?", "opening hours"),
    (r"\b(where are you|based|located|location|office|address)\b", "Where are you based?", "where we are"),
    (r"\bhost(ing)?\b|\bdomain\b", "Do you host websites?", "hosting"),
    (r"\b(flutter|ios|android|mobile apps?)\b", "Do you build mobile apps?", "mobile apps"),
    (r"\b(speak|talk) (to|with) (someone|somebody|a (real )?(person|human)|the owner|a manager|your team)\b|real person|\bhuman\b",
     "Can I talk to a person?", "talking to a person"),
]
QUESTIONS = [(re.compile(p, re.I), q, topic) for p, q, topic in QUESTIONS]


def _price_question(text: str) -> str:
    for rx, thing in THINGS:
        if rx.search(text):
            return f"How much is {thing}?"
    return "How much does it cost?"


def call_questions(transcript: list) -> list[tuple[str, str]]:
    """[(question, topic)] the caller asked on one call, each once, in the order asked."""
    said = [t[2] for t in (transcript or []) if len(t) > 2 and t[1] == "u" and t[2]]
    out, seen = [], set()
    for i, text in enumerate(said):
        if i >= 2 and not ASKING.search(text):
            continue  # later turns are mostly answers ("Bank transfer is fine")
        for rx, q, topic in QUESTIONS:
            if rx.search(text):
                q = q or _price_question(text)
                if q not in seen:
                    seen.add(q)
                    out.append((q, topic))
                break
    return out


def asked_about_service(row: dict) -> bool:
    """The caller asked about one of our services: Fin looked one up, an order was taken, or they named one."""
    if row.get("order_number"):
        return True
    for t in row.get("transcript") or []:
        if len(t) > 2 and t[1] == "t" and str(t[2]).startswith("get_service"):
            return True
        if len(t) > 2 and t[1] == "u" and any(rx.search(t[2] or "") for rx, _ in THINGS):
            return True
    return False


def top_questions(now_rows: list, prev_rows: list, n: int = 6) -> list:
    """[[question, times asked, change from the period before]], most asked first."""
    cur = Counter(q for r in now_rows for q, _ in call_questions(r["transcript"]))
    old = Counter(q for r in prev_rows for q, _ in call_questions(r["transcript"]))
    return [[q, c, c - old.get(q, 0)] for q, c in sorted(cur.items(), key=lambda x: (-x[1], x[0]))[:n]]


def share_words(part: int, whole: int) -> str:
    """'about two in three', 'almost all', 'about one in four'..."""
    if not whole:
        return "none"
    r = part / whole
    if r >= 0.95:
        return "almost all"
    if r <= 0.05:
        return "hardly any"
    best = min([(1, 4), (1, 3), (1, 2), (2, 3), (3, 4)], key=lambda f: abs(r - f[0] / f[1]))
    words = {1: "one", 2: "two", 3: "three", 4: "four"}
    return f"about {words[best[0]]} in {words[best[1]]}"


def _list(items: list[str]) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " or " + items[-1]


REST = {"Call back booked": "Most of the rest booked a call back.", "Handed to a person": "Most of the rest went to a person.",
        "Hung up early": "Most of the rest hung up before ordering.", "Question answered": "Most of the rest only wanted a price or a date."}


def funnel_notes(calls: list, answered_rows: list, asked_rows: list, by_fin: int) -> list[str]:
    """One sentence for each step of 'From call to order', from the calls themselves."""
    total, answered, asked = len(calls), len(answered_rows), len(asked_rows)
    from_calls = sum(1 for r in asked_rows if r["order_number"])
    if not total:
        return ["No calls in this period yet."] * 4
    dropped = total - answered
    first = ("Fin picked up every call." if not dropped else
             f"Fin picked up almost every call. {'One caller' if dropped == 1 else f'{dropped} callers'} hung up in the first seconds."
             if dropped / total <= 0.1 else
             f"Fin picked up {answered} of {total} calls. The other {dropped} hung up in the first seconds.")
    asked_ids = {r["id"] for r in asked_rows}
    other = [t for r in answered_rows if r["id"] not in asked_ids for _, t in call_questions(r["transcript"]) if t != "prices"]
    topics = [t for t, _ in Counter(other).most_common(3)]
    second = (f"{share_words(asked, answered).capitalize()} answered calls were about a service."
              if answered else "No calls were answered.")
    if topics and asked < answered:
        second += f" The rest were questions about {_list(topics)}."
    if asked:
        third = f"{share_words(from_calls, asked).capitalize()} callers who asked about a service went on to order."
        rest = Counter(r["outcome"] for r in asked_rows if not r["order_number"])
        if rest:
            third += " " + REST.get(rest.most_common(1)[0][0], "")
    else:
        third = "Nobody asked about a service in this period."
    if not from_calls:
        fourth = "No calls became an order in this period."
    elif by_fin == from_calls:
        fourth = "These orders were booked without anyone on the team picking up the phone."
    else:
        fourth = f"Fin booked {by_fin} of these orders on its own; a person took over for the other {from_calls - by_fin}."
    return [first, second.strip(), third.strip(), fourth]
