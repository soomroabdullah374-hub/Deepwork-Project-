"""What the Agent screen sets up for Fin: voice, personality, languages, the call funnel and the test calls
that a new version has to pass before it goes live."""
import re
from datetime import datetime

from ..config import Settings, get_settings
from ..timefmt import ago_label, day_month, local, now
from . import assistant, settings_store

VOICES = ["Warm", "Bright", "Calm"]
LANGS = ["English", "Urdu", "Sindhi"]
DEFAULT_TRAITS = [2, 1, 1]
# ElevenLabs' own default voice; the voice string needs an id before speed and the other settings can be added
DEFAULT_ELEVENLABS_VOICE = "UgBBYS2sOqTuMpoF3BR0"
# stability and similarity for each style: steady, lively, soft
STYLE = {"Warm": (0.6, 0.8), "Bright": (0.35, 0.75), "Calm": (0.8, 0.8)}

TONE = ["Speak very formally and politely, without slang.", "Speak formally and politely.", "Keep a friendly, balanced tone.",
        "Be relaxed and friendly.", "Be casual and chatty, but always polite."]
DETAIL = ["Answer in as few words as possible, one short sentence per reply.", "Keep answers brief: one or two short sentences per reply.",
          "One or two short sentences per reply: the key facts and a little context.",
          "Two or three short sentences per reply, with the details callers usually need, like what is included.",
          "Give full details, like what is included, timings and revisions, in short spoken sentences, a few per reply."]
SELL = ["Never suggest extra services.", "Only mention extra services if the caller asks about them.",
        "You may offer once to tell the caller about add-ons.", "Suggest one extra service that fits, once per call.",
        "Suggest extras that fit whenever it helps, but never push."]


def traits(agent: dict) -> list[int]:
    t = agent.get("traits") or DEFAULT_TRAITS
    return [min(4, max(0, int(x))) for x in (list(t) + DEFAULT_TRAITS)[:3]]


def langs(agent: dict) -> list[str]:
    return [x for x in (agent.get("langs") or ["English"]) if x in LANGS] or ["English"]


def manner(agent: dict) -> str:
    """The lines of Fin's instructions that come from the Personality sliders."""
    tf, td, ts = traits(agent)
    return "\n".join(f"- {x}" for x in (DETAIL[td], TONE[tf], SELL[ts]))


def style_text(agent: dict) -> str:
    """The same with the languages the owner chose for the phone line."""
    ls = langs(agent)
    if len(ls) == 1:
        lang = f"Speak {ls[0]}."
    else:
        lang = (f"You can speak {', '.join(ls[:-1])} and {ls[-1]}. Reply in the language the caller uses if it is one of these; "
                f"otherwise carry on in {ls[0]}.")
    return f"{manner(agent)}\n- {lang}"


def style_name(agent: dict) -> str:
    return agent.get("voice") if agent.get("voice") in VOICES else "Warm"


def _named_voice(agent: dict, s: Settings) -> str:
    return agent.get("voice_id") or {"Warm": s.voice_warm, "Bright": s.voice_bright, "Calm": s.voice_calm}[style_name(agent)] or s.voice_name


def voice_id(agent: dict, s: Settings) -> str:
    """The ElevenLabs voice Fin speaks with in the app: the one chosen for the phone line, if that is an ElevenLabs voice too."""
    named = _named_voice(agent, s) if s.voice_tts_provider.lower() == "elevenlabs" else ""
    return (named or DEFAULT_ELEVENLABS_VOICE).split("-")[0]


def voice_string(agent: dict, s: Settings) -> str:
    """The voice attribute for <ConversationRelay>. With ElevenLabs the chosen style and speaking speed travel in the
    voice string: [voice id]-[model]-[speed]_[stability]_[similarity]. Other providers take a voice name only."""
    named = _named_voice(agent, s)
    if s.voice_tts_provider.lower() != "elevenlabs":
        return named
    parts = (named or DEFAULT_ELEVENLABS_VOICE).split("-")
    vid = parts[0]
    model = parts[1] if len(parts) > 1 and not re.match(r"^\d", parts[1]) else ""
    speed = min(1.2, max(0.7, float(agent.get("speed") or 100) / 100))
    if model.startswith(("v3", "v4")):
        speed = 1.0  # these models have no speed control: any other value is rejected
    stability, similarity = STYLE[style_name(agent)]
    return f"{vid}{'-' + model if model else ''}-{speed:.2f}_{stability:.2f}_{similarity:.2f}"


def line_status() -> tuple[str, str]:
    """What the Agent screen says next to Fin, and the colour of the dot: ok, warn or off."""
    from .fin_voice import is_paused
    s = get_settings()
    line = s.voice_enabled and bool(s.twilio_phone_number)
    if not (line or s.app_calls_enabled):
        return "Not taking calls yet: add the AssemblyAI, Grok and ElevenLabs keys", "off"
    instead = ("calls go to your phone" if s.owner_phone else "callers leave a voicemail") if line else "callers in the app can type or book a call back"
    if is_paused():
        return f"Paused: {instead}", "warn"
    if line and not s.llm_enabled and not s.app_calls_enabled:
        return f"No AI key yet: {instead}", "warn"
    return "Answering calls now" if s.app_calls_enabled else "Answering the phone line, not the app yet", "ok"


def when_long(at: str) -> str:
    """'3 days ago', '2 weeks ago' or '20 Nov' for a stored time; old entries keep their own label."""
    try:
        dt = datetime.fromisoformat(at)
    except (TypeError, ValueError):
        return str(at)
    days = (local(now()).date() - local(dt).date()).days
    if 7 <= days < 28:
        return f"{days // 7} week{'s' if days >= 14 else ''} ago"
    return ago_label(dt) if days < 7 else day_month(dt)


# ---------------------------------------------------------------- the call funnel

STEPS = ["Greeting", "Understand", "Quote", "Details", "Read-back", "Confirmed"]
PRICE = re.compile(r"\$\s?\d|\bdollars?\b", re.I)
ASK_DETAILS = re.compile(r"your name|best number|email|which services?", re.I)  # the same signs Fin uses during a call
READ_BACK = re.compile(r"\btotal\b", re.I)
CONFIRM_Q = re.compile(r"shall i|should i|go ahead|place (this|the|it)|confirm", re.I)


def _secs(t) -> int | None:
    m = re.match(r"^(\d+):(\d\d)$", str(t))
    return int(m.group(1)) * 60 + int(m.group(2)) if m else None


def call_steps(call: dict) -> tuple[int, list[int | None]]:
    """How far a call got (0 greeting .. 5 confirmed order) and when it reached each step, in seconds, if known."""
    at: list[int | None] = [0, None, None, None, None, None]
    for row in call.get("transcript") or []:
        if not isinstance(row, list) or len(row) < 3:
            continue
        t, who, text = _secs(row[0]), row[1], str(row[2])
        if t is None:
            continue
        if who == "u" and at[1] is None:
            at[1] = t
        elif who == "t":
            if text.startswith("get_service") and at[2] is None:
                at[2] = t
            if text.startswith("confirm_order") and at[5] is None:
                at[5] = t
        elif who == "a" and at[1] is not None:
            if at[2] is None and PRICE.search(text):
                at[2] = t
            if at[3] is None and ASK_DETAILS.search(text):
                at[3] = t
            if at[4] is None and READ_BACK.search(text) and CONFIRM_Q.search(text):
                at[4] = t
    if call.get("order_number"):
        reached = 5
    else:
        reached = max(i for i, x in enumerate(at) if x is not None)
        if reached == 0 and call.get("outcome") != "Hung up early":
            reached = 1  # the caller spoke even if the transcript kept no line of it
    return reached, at


def funnel(calls: list[dict]) -> dict:
    """Calls that reached each step, the average time spent in it, and why callers left there."""
    n = [0] * 6
    spent: list[list[int]] = [[] for _ in range(6)]
    left_quick = 0
    left_q = {"answered": 0, "person": 0, "callback": 0}
    for c in calls:
        reached, at = call_steps(c)
        for i in range(reached + 1):
            n[i] += 1
        end = c.get("duration_sec") or 0
        for i in range(reached + 1):
            if at[i] is None:
                continue
            nxt = next((at[j] for j in range(i + 1, reached + 1) if at[j] is not None), None)
            if nxt is None and i == reached:
                nxt = end
            if nxt is not None and nxt >= at[i]:
                spent[i].append(nxt - at[i])
        if reached == 0 and end <= 5:
            left_quick += 1
        if reached == 1:
            if c.get("outcome") == "Question answered":
                left_q["answered"] += 1
            elif c.get("outcome") == "Handed to a person":
                left_q["person"] += 1
            elif c.get("outcome") == "Call back booked":
                left_q["callback"] += 1
    left = [n[i] - (n[i + 1] if i < 5 else 0) for i in range(6)]

    def people(k: int, one: str, many: str) -> str:
        return f"{k} {one if k == 1 else many}"

    notes = []
    k = left[0]
    notes.append("No caller hung up during the greeting." if not k else
                 people(k, "caller", "callers") + " hung up during the greeting" + (", mostly within 5 seconds." if left_quick * 2 > k else "."))
    k = left[1]
    if not k:
        notes.append("Every caller who spoke went on to a price or an order.")
    elif left_q["answered"] == k:
        notes.append(people(k, "caller", "callers") + " only had a question. Fin answered it and they left.")
    else:
        parts = [f"Fin answered {left_q['answered']}"] if left_q["answered"] else []
        if left_q["person"]:
            parts.append(f"{left_q['person']} went to a person")
        if left_q["callback"]:
            parts.append(f"{left_q['callback']} booked a call back")
        rest = k - left_q["answered"] - left_q["person"] - left_q["callback"]
        if rest:
            parts.append(f"{rest} hung up")
        notes.append(people(k, "caller", "callers") + " stopped after a question: "
                     + (", ".join(parts[:-1]) + " and " + parts[-1] if len(parts) > 1 else parts[0]) + ".")
    notes.append("No caller stopped at the price." if not left[2] else people(left[2], "caller", "callers") + " heard the price and stopped there.")
    notes.append("No caller stopped while giving their details." if not left[3] else
                 people(left[3], "caller", "callers") + " stopped while giving their details.")
    notes.append("No caller changed their mind at the read-back." if not left[4] else
                 people(left[4], "caller", "callers") + " changed their mind at the read-back.")
    notes.append("No call has ended with an order yet." if not n[5] else people(n[5], "call", "calls") + " ended with a confirmed order.")
    return {"steps": [[STEPS[i], n[i], round(sum(spent[i]) / len(spent[i])) if spent[i] else None, notes[i]] for i in range(6)]}


# ---------------------------------------------------------------- test calls

PRICE_QUESTIONS = [("How much is a website?", ["WEB-002", "WEB-001"]), ("How much is a logo?", ["GFX-001"]),
                   ("What does a chatbot cost?", ["AI-001"]), ("Can you build an online shop?", ["WEB-003"]),
                   ("How much are reels for Instagram?", ["VID-001"]), ("How much is a podcast edit?", ["VID-004"]),
                   ("How much is a phone agent?", ["AI-002"])]
POLICY_QUESTIONS = ["How do I pay?", "Do you give refunds?", "Where are you based?", "How many revisions do I get?",
                    "When are you open?", "How long does a website take?"]


def run_checks(cfg: dict) -> list[list]:
    """26 test calls against the new settings, without a phone line: [what was tried, passed, what to fix]."""
    from . import fin_voice
    out: list[list] = []

    def check(name: str, ok, fix: str) -> None:
        out.append([name, bool(ok), "" if ok else fix])

    greet = cfg.get("greeting", "")
    g = greet.lower()
    check("The greeting says Fin is automated", re.search(r"automated|ai assistant|virtual assistant", g),
          "The greeting must say that Fin is an automated assistant.")
    check("The greeting says the call is recorded", "record" in g, "The greeting must say that the call may be recorded.")
    check("The greeting takes under 15 seconds", len(greet) <= 220, "Shorten the greeting to 220 characters or fewer.")

    services = assistant.catalogue()
    svc = {s["code"]: s for s in services}
    check("The price list has services to offer", any(s["availability"] != "paused" for s in services),
          "Open at least one service in the catalogue.")
    for q, codes in PRICE_QUESTIONS:
        a = assistant.rules_or_kb(q)
        missing = [c for c in codes if c not in svc]
        wrong = [c for c in codes if c in svc and svc[c]["availability"] != "paused"
                 and (m := re.match(r"\$[\d,]+", svc[c]["price_label"])) and m.group(0) not in a["text"]]
        check(f'A caller asks "{q}"', not a.get("unknown") and not missing and not wrong,
              f"{', '.join(missing)} is missing from the catalogue." if missing else "The answer does not match the catalogue price.")
    for q in POLICY_QUESTIONS:
        a = assistant.rules_or_kb(q)
        check(f'A caller asks "{q}"', not a.get("unknown"), "Add the answer to the knowledge base, or lower the match score.")
    a = assistant.rules_or_kb("Can I talk to a person, please?")
    check("A caller asks for a person", a.get("person"), "Requests for a person must go to the team.")
    a = assistant.rules_or_kb("Can you call me back tomorrow?")
    check("A caller wants a call back", a.get("tab") == 1, "Call-back requests must open the download links for the app, where call backs are booked.")
    a = assistant.rules_or_kb("Where is my order DW-2026-0042?")
    check("A caller asks about an order", a.get("tab") == 2, "Order questions must go to order tracking.")

    days = settings_store.get("business").get("days") or []
    check("Opening hours are set for call backs", any(d and d[0] for d in days), "Open at least one day in Settings.")
    rules = cfg.get("rules") or []
    bad = [r["code"] for r in rules if isinstance(r.get("value"), (int, float)) and not isinstance(r.get("value"), bool)
           and not r["min"] <= r["value"] <= r["max"]]
    check("Every hand-over rule is within its limits", not bad, f"Check {', '.join(bad)}.")
    try:
        system = fin_voice.build_system(cfg)
    except Exception:  # a broken document or rule must stop the version, not a live call
        system = ""
    codes = [c for c in fin_voice.RULE_TEXT if f"- {c}:" not in system]
    check("Fin's instructions include every rule", system and not codes, "Fin's instructions could not be built from these settings.")
    check("Fin's instructions fit in one call", system and len(system) < 400_000, "The knowledge base is too long for one call. Shorten or retire documents.")
    check("Fin speaks at least one language", langs(cfg) and set(cfg.get("langs") or ["English"]) <= set(LANGS), "Pick a language.")
    check("The speaking speed suits the voice", 80 <= int(cfg.get("speed") or 100) <= 120, "Set the speed between 0.80 and 1.20.")
    return out
