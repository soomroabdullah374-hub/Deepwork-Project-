# DeepWork backend

Python API for the DeepWork website (`Webapp/`) and the owner dashboard (`Dashboard/`). It stores everything in Postgres (Neon), answers website chat and phone calls with Claude, sends email from a Gmail account (or Resend), and takes calls with Twilio.

## Run it

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env        # then fill in DATABASE_URL and SECRET_KEY at least
.venv/bin/python -m scripts.migrate --demo
.venv/bin/uvicorn app.main:app --port 8000
```

- `scripts.migrate` creates the tables and loads the service catalogue, the knowledge base and the default settings. Without `--demo` the dashboard starts empty: no orders or calls, the agent at version 1, no website changes yet. `--demo` also loads the design's sample orders, calls, emails and two extra knowledge documents, and the made-up history on the Agent and Website screens. They are marked `demo` and are never emailed. Remove them with `python -m scripts.clear_demo` (versions activated since stay).
- The starting knowledge documents describe the studio as the design does, team names included. Edit them on the Knowledge screen if yours differ: Fin answers from them.
- New orders name the first owner as their coordinator. Orders over the Large order amount (rule E8 on the Agent screen) wait for a person; `AUTO_ORDER_LIMIT_CENTS` applies only if that rule has no amount.
- Until the owner sets the studio's number on the Website screen, the website and the email footer show the Twilio number (`TWILIO_PHONE_NUMBER`) if there is one, else the design's sample number.
- The first owner account is created on start-up from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Add more people with `python -m scripts.create_user email "Name" --role Staff`, or invite them from Settings in the dashboard.
- `GET /api/health` shows which services are switched on.

The API works without any outside service keys:

| Missing key | What happens |
|---|---|
| `ANTHROPIC_API_KEY` | The website assistant uses built-in answers. Fin does not answer calls; calls go to the owner's phone or to voicemail. |
| No email account | Emails are saved in the log as Queued and go out once you connect a Google account (dashboard, Settings > Email sending). |
| `TWILIO_*` | No phone line, no text messages, no call alerts. |

## Prices on the website

The website reads the dashboard's catalogue with the site settings (`GET /api/public/site`, `services`), so a price,
lead time or availability changed on the Catalogue screen shows on every page within about 30 seconds: the header menu,
the home page, Pricing, Services, each service page, the project form and the chat. A paused service is published
without its price and reads "Paused". The project form prices each choice from the lowest catalogue price behind it
(`PROJECT_TYPES` in `app/routers/public.py`). Until the API answers, the website shows the design's own prices.

## What is where

| Path | What it does |
|---|---|
| `app/routers/public.py` | Website: order tracking, project requests, contact form, call back booking, the assistant, catalogue and site text |
| `app/routers/auth.py` | Dashboard sign-in, password change, team invites |
| `app/routers/screens.py` | Read-only data for each dashboard screen, in the shapes the screens were designed with |
| `app/routers/actions.py` | Everything the dashboard changes: orders, escalations, inbox replies, knowledge base, catalogue, Fin's settings, website text, team and alerts |
| `app/routers/voice.py` | Twilio webhooks and the ConversationRelay WebSocket |
| `app/routers/mail_setup.py` | The dashboard's email setup screen: the live test, saving and removing the account |
| `app/services/fin_voice.py` | Fin on the phone: the conversation with Claude, its tools (price list, orders, call backs, hand-over), the live view and the call summary |
| `app/services/assistant.py` | Fin on the website chat |
| `app/services/email.py` | Email queue, sending, delivery webhooks and every email the system sends |
| `app/services/mail_account.py` | The Google account emails go out from: the test, the encrypted app password, the daily limit |
| `app/services/email_types.py` | The 11 kinds of email and their words, as the setup screen previews them |
| `app/services/app_link.py` | "Send me the app link": the store links and who gets them |
| `app/services/phone.py` | Twilio REST calls: texts, alert calls, ringing the owner, request signatures |
| `app/services/activity.py` | "Happening now" on the website's About page: recent calls, orders and call backs, without naming customers |
| `app/services/busy_line.py` | Every line busy: the caller is promised a call back, and Fin rings them when a line comes free |
| `migrations/` | `001_schema.sql` tables, `002_seed.sql` reference data, `003_demo.sql` sample data |

## Phone calls (Twilio)

1. Buy a voice number in Twilio and finish the ConversationRelay onboarding in the Twilio Console (Voice > ConversationRelay).
2. Set `PUBLIC_API_URL` to the public **https** address of this API. Twilio needs `wss://` for the live conversation.
3. In the number's settings, set "A call comes in" to Webhook, `POST https://YOUR-API/api/voice/incoming`.
4. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` and `OWNER_PHONE` (where hand-overs and alerts ring).

Fin follows the rules on the dashboard's Agent screen. When a rule says a person should take over, the call is put through to `OWNER_PHONE` during opening hours, and otherwise Fin promises a call back. Pausing Fin sends new calls straight to the owner, or to voicemail when there is no owner phone. Each call's transcript, details and summary appear under Calls.

Fin talks to five callers at once, as the Live screen shows. A sixth caller hears that every line is busy and that Fin will ring them back within 10 minutes, and the Live screen counts who is waiting. Every 30 seconds the server rings the callers who have waited longest, one per free line, from `TWILIO_PHONE_NUMBER`; when they pick up, Fin takes the call as it does an incoming one and knows it is a call back. A voicemail gets a short message. After three tries a few minutes apart, after half an hour without a free line, or when Fin is paused, the call back goes to the inbox for a person and the owner is alerted as chosen in Settings > Alerts. A caller who hid their number is asked to ring again instead. A caller who rings again and gets through is not rung back.

## Claude

The website assistant and Fin use `claude-opus-5-5` at `low` effort, so replies stay quick. Server-side fallbacks are on (`ANTHROPIC_FALLBACKS=true`): if Claude declines a request, a fallback model answers instead. Set it to `false` to turn that off.

## Email

Emails go out from one Google account. The owner connects it in the dashboard under Settings > Email sending: a Gmail
or Google Workspace address and an [app password](https://myaccount.google.com/apppasswords). The screen signs in,
sends a test and only then saves. The password is stored encrypted with a key made from `SECRET_KEY`, so when
`SECRET_KEY` changes the app password has to be entered again.

- The same screen turns each of the 11 kinds of email on or off. Three of them go to the team; who gets those is set in
  Settings > Alerts.
- A normal Gmail account sends about 500 emails in 24 hours. Past 400 the dashboard warns the team and team emails wait,
  so customers' emails still go out. At 500 everything waits until there is room again.
- When Google refuses the account, emails wait and the dashboard says what Google answered.
- The server needs to reach `smtp.gmail.com` on port 587 or 465. Some hosts close both on free plans.
- Every email is in the Email log. Gmail reports that it accepted an email, not that it was opened or delivered.

Resend works as well: set `RESEND_API_KEY` and `EMAIL_FROM`. It is used only while no Google account is connected. For
delivery updates, add a webhook in Resend to `https://YOUR-API/api/webhooks/resend` (events: sent, delivered, bounced,
complained, delivery delayed) and put its signing secret in `RESEND_WEBHOOK_SECRET`.

## Tests

The tests need an empty Postgres database they can wipe:

```bash
.venv/bin/pip install -r requirements-dev.txt
TEST_DATABASE_URL=postgresql://postgres@localhost:5432/deepwork_test .venv/bin/python -m pytest
```

The phone tests replace Twilio and Claude with fakes, so they run without keys.
