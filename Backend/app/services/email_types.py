"""The emails DeepWork sends to customers and to the team: what each one says and when it goes out.

The dashboard's email setup (Settings > Email sending) lists them with a switch and a preview, and the same words go
out in the real emails, so the preview is always what people get.
"""

# (key, name, when it is sent, on from the start, [subject, first line, second line], button)
TYPES: list[tuple[str, list[tuple]]] = [
    ("Customers", [
        ("confirm", "Order confirmation", "Sent when Fin or the website saves an order", True,
         ["{name}, your order {order} is saved", "Hi {name}, thanks for your order with DeepWork.",
          "Order {order}: {service}, {price}. A person will confirm the details within one working day."], "View your order"),
        ("summary", "Call summary", "Sent after each call with Fin, with what was agreed", True,
         ["Your call with Fin, {date}", "Hi {name}, here is what you and Fin agreed on the call.",
          "{summary}. Reply to this email if anything is wrong."], "See the full summary"),
        ("callback", "Call back booked and reminder", "Sent when booked, and again one hour before", True,
         ["Your call back is booked for {time}", "Hi {name}, {person} will call you on {time}.",
          "You will get a reminder one hour before. Need another time? Change it in the app."], "Change the time"),
        ("status", "Order updates", "Sent when an order moves to the next stage", True,
         ["Order {order}: {stage}", "Hi {name}, your order has moved to {stage}.", "{note}"], "Track your order"),
        ("review", "Ready for your review", "Sent when there is something to check", True,
         ["Your first version is ready to review", "Hi {name}, the first version of {service} is ready.",
          "Leave notes right on it. Two rounds of changes are included."], "Review it now"),
        ("delivered", "Delivery and invoice", "Sent with the final files and the balance due", True,
         ["{service} is delivered", "Hi {name}, everything is ready and handed over.",
          "Balance due: {due}. Your files stay in the app for 12 months."], "Download your files"),
        ("receipt", "Payment receipt", "Sent when a payment is recorded", True,
         ["Receipt for {amount}", "Hi {name}, we received {amount} for order {order}.",
          "Thank you. Keep this email for your records."], ""),
        ("applink", "App download link", "Sent when someone asks the website for the app link", True,
         ["Your DeepWork app link", "Hi, here is the link you asked for.",
          "Install the free app, sign in with Google or email, then tap the ring to talk to Fin."], "Get the app"),
    ]),
    ("Your team", [
        ("neworder", "New order alert", "To the coordinator when an order comes in", True,
         ["New order {order} from {name}", "{name} ordered {service} for {price}.",
          "Fin took it on a call at {time}. Confirm it within one working day."], "Open in the dashboard"),
        ("escalation", "Hand-over alert", "When Fin passes a caller to a person", True,
         ["{name} wants to talk to a person", "Fin handed over a call at {time}.",
          "Reason: {reason}. Call them back from the Escalations page."], "Open the escalation"),
        ("daily", "Daily summary at 7 pm", "To the owner: calls, orders and money for the day", False,
         ["Today at DeepWork: {calls} calls, {orders} orders", "Here is how today went.",
          "{calls} calls, {orders} new orders worth {value}. {late} orders are close to their date."], "See the overview"),
    ]),
]
BY_KEY = {t[0]: t for _, items in TYPES for t in items}
DEFAULTS = {t[0]: t[3] for t in BY_KEY.values()}
TEAM = {t[0] for t in TYPES[1][1]}


class _Blank(dict):
    def __missing__(self, key):
        return ""


def _tidy(text: str) -> str:
    """One space between words, and no doubled full stop where a filled-in sentence already ended with one."""
    text = " ".join(text.split())
    while ".." in text:
        text = text.replace("..", ".")
    return text.replace(" .", ".")


def fill(key: str, second: str | None = None, **values) -> tuple[str, str, str]:
    """The subject, the text (one paragraph per line) and the button of an email. `second` replaces the second
    paragraph where the usual one does not fit, for example an order that came through the website, not a call."""
    _, _, _, _, words, button = BY_KEY[key]
    v = _Blank({k: ("" if x is None else str(x)) for k, x in values.items()})
    subject, first, usual = (_tidy(w.format_map(v)) for w in words)
    body = [first] + [x for x in [_tidy(second) if second is not None else usual] if x]
    return subject, "\n".join(body), button


def for_dashboard() -> list:
    """The list as the email setup screen shows it."""
    return [[group, [[k, n, d, 1 if on else 0, words, button] for k, n, d, on, words, button in items]] for group, items in TYPES]
