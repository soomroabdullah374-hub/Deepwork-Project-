# DeepWork backend

Python API for the DeepWork website (`Webapp/`), the owner dashboard (`Dashboard/`) and the customers' phone app (`App/`). It stores everything in Postgres (Neon), holds Fin's calls inside the app (AssemblyAI hears, Grok answers, ElevenLabs speaks), answers the typed chat, sends email from a Gmail account (or Resend) and notifications to the app. A normal phone line with Twilio is optional.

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
- The first owner account is created on start-up from `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Add more people with `python -m scripts.create_user email "Name" --role Staff`, or invite them from Settings in the dashboard.
- `GET /api/health` shows which services are switched on.

The API works without any outside service keys:

| Missing key | What happens |
|---|---|
| `ASSEMBLYAI_API_KEY`, `ELEVENLABS_API_KEY`, or both `XAI_API_KEY` and `ANTHROPIC_API_KEY` | No calls in the app. The app says so and offers the chat and a call back. |
| Both `XAI_API_KEY` and `ANTHROPIC_API_KEY` | The typed chat uses built-in answers. One of the two is enough for the chat and for calls in the app. |
| No email account | Emails are saved in the log as Queued and go out once you connect a Google account (dashboard, Settings > Email sending). Until then nobody can sign in to the app with a code. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | The app does not offer "Continue with Google". |
| `TWILIO_*` | No phone line, no text messages, no call alerts to the owner's phone. |

## At a host

`render.yaml` in the main folder sets it up on Render, and the main `README.md` has the order of the steps. At another host:

- Build with `pip install -r requirements.txt` (Python 3.13), run `python -m scripts.migrate` before each start (it can run any number of
  times), and start with `uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 1`.
- **One process**: one instance, one worker. Calls that are going on live in its memory, and the people who listen in or join from the
  dashboard have to reach the same process. Say `--workers 1`, because some hosts ask for more through `WEB_CONCURRENCY`. Stopping it
  ends the calls that are going on; it needs up to 20 seconds to finish them properly.
- The host has to allow WebSockets, serve https, let the server reach `smtp.gmail.com` on port 587 or 465, and not put it to sleep.
- **Health check**: `GET /api/up`. It answers without asking the database.
- Set `PUBLIC_API_URL` to the server's own https address, and `CLIENT_IP_HEADER` to the header in which the host writes the visitor's
  address. Without it all visitors count as one, and the limits against floods of requests stop everybody.

**The database can sleep.** Neon's smallest plan counts the hours a database is awake and the data that leaves it. While somebody uses
the website, the app or the dashboard, the server looks every 30 seconds for reminders, emails, notifications and promised calls that are
due (`app/worker.py`). Four minutes after the last person has left it stops asking, and wakes up by itself for the next thing that is due.
An open dashboard keeps the database awake. Its screens repeat their questions every few seconds, so long lists come out of the database
only when something in them has changed (`kept` in `app/db.py`).

## Prices on the website

The website reads the dashboard's catalogue with the site settings (`GET /api/public/site`, `services`), so a price,
lead time or availability changed on the Catalogue screen shows on every page within about 30 seconds: the header menu,
the home page, Pricing, Services, each service page, the project form, the chat and the phone app. A paused service is published
without its price and reads "Paused". The project form prices each choice from the lowest catalogue price behind it
(`PROJECT_TYPES` in `app/routers/public.py`). Until the API answers, the website shows the design's own prices.

## Calls in the app

1. The app opens a secure WebSocket to this API (`/api/app/call`). No phone number is involved, on either side.
2. The microphone's sound streams up; AssemblyAI turns it into text while the customer talks.
3. Grok writes Fin's reply from the price list, the knowledge base and the customer's own orders. Without a Grok key Claude does.
4. ElevenLabs speaks the reply sentence by sentence, and it plays while the rest is still being written.
5. What Fin notes down fills the order card in the app. After the call the customer checks it and sends it to the team.

Set `ASSEMBLYAI_API_KEY`, `XAI_API_KEY`, `ELEVENLABS_API_KEY` and `PUBLIC_API_URL` (the public **https** address of this API).

- **A person from the team** follows a call on the dashboard's Live screen and can join it with the microphone of their browser. When a customer asks for a person, the dashboard rings for 75 seconds; if nobody picks up, or the studio is closed, Fin offers a call back. The team can also ring a customer in the app from the inbox and from a booked call back. When the app is closed, a notification with a ringing sound arrives.
- **Limits**: a call lasts 45 minutes at most and a customer can talk to Fin for two hours a day, so a forgotten phone does not run up a bill. A lost connection has 20 seconds to come back to the same call.
- **Urdu** uses another voice model (`APP_VOICE_MODEL_URDU`), which has no setting for the speed. `APP_VOICE_URDU` gives Urdu a voice of its own.
- **Recordings** are kept only for customers who allow it in the app's account, for 30 days.
- The styles on the dashboard's Agent screen use the voices in `VOICE_WARM`, `VOICE_BRIGHT` and `VOICE_CALM` (ElevenLabs voice ids).

## What is kept, and deleting it

The website's Privacy page (`Webapp/app/privacy`) says what the studio keeps, for how long, and which companies handle it. It asks
this API (`GET /api/public/privacy`) which of those services are switched on, so it names only the ones in use.

- **Every day** the server deletes recordings of calls in the app after 30 days, recordings of phone calls at Twilio after 90 days,
  counted website visits after 400 days, sign-in codes after 2 days, and the notification log and asked-for app links after 30 days.
- **"Delete my account" in the app** removes the account, the chats, the recordings, what was said in the calls and the customer's
  messages. Orders stay: they are the studio's records.
- **Someone writes that they want to be deleted**, and has no account in the app:

  ```bash
  .venv/bin/python -m scripts.forget person@example.com            # shows what there is
  .venv/bin/python -m scripts.forget person@example.com --delete   # deletes it
  ```

  It takes a phone number too. Orders are listed and stay.

## Signing in to the app, and notifications

Customers sign in with a six-digit code by email or with Google. For Google, make an OAuth client of the type "Web
application" in the Google Cloud console, with `<PUBLIC_API_URL>/api/app/auth/google/callback` as an authorized redirect URI,
and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Orders and messages with the same, confirmed email address show up in
the account by themselves.

Notifications (order updates, answers from the team, reminders 15 minutes before a call back, calls from the team) go out through
Expo's push service and need no key here. `App/README.md` says what the builds of the app need.

## What is where

| Path | What it does |
|---|---|
| `app/routers/public.py` | Website: order tracking, project requests, contact form, the app link, the assistant, catalogue and site text |
| `app/routers/app_api.py` | The phone app: sign-in, account, orders, requests, call backs, chat, past calls |
| `app/routers/app_call.py` | The phone app's calls: the WebSocket, and calls from the team that ring in the app |
| `app/routers/auth.py` | Dashboard sign-in, password change, team invites |
| `app/routers/screens.py` | Read-only data for each dashboard screen, in the shapes the screens were designed with |
| `app/routers/actions.py` | Everything the dashboard changes: orders, escalations, inbox replies, knowledge base, catalogue, Fin's settings, website text, team and alerts |
| `app/routers/voice.py` | Twilio webhooks and the ConversationRelay WebSocket |
| `app/routers/mail_setup.py` | The dashboard's email setup screen: the live test, saving and removing the account |
| `app/worker.py` | What the server does by itself: reminders, sending, call backs, cleaning up |
| `app/services/app_live.py` | A call in the app from start to end, with everybody who is in it |
| `app/services/app_prompt.py` | What Fin is told on those calls, its tools, and the sentences that are always the same |
| `app/services/speech.py`, `spoken.py`, `call_audio.py` | Hearing and speaking; how amounts and numbers are read out; the recording |
| `app/services/llm.py` | Which AI writes Fin's words, and how each one is asked |
| `app/services/app_calls.py`, `app_chat.py`, `app_orders.py`, `app_users.py`, `app_auth.py` | The app's past calls, chat, orders, account and sign-in |
| `app/services/callbacks.py` | Call backs: free times, booking, moving, reminders |
| `app/services/push.py` | Notifications to the app |
| `app/services/fin_voice.py` | Fin on a Twilio phone line: the conversation with Claude, its tools (price list, orders, call backs, hand-over), the live view and the call summary |
| `app/services/assistant.py` | The website's chat |
| `app/services/email.py` | Email queue, sending, delivery webhooks and every email the system sends |
| `app/services/mail_account.py` | The Google account emails go out from: the test, the encrypted app password, the daily limit |
| `app/services/privacy.py`, `scripts/forget.py` | What is known about one person, and deleting it |
| `app/services/email_types.py` | The 11 kinds of email and their words, as the setup screen previews them |
| `app/services/app_link.py` | "Send me the app link": the store links and who gets them |
| `app/services/phone.py` | Twilio REST calls: texts, alert calls, ringing the owner, request signatures |
| `app/services/feed.py` | "As it happens" on the dashboard's Overview: the busy lines, then the newest calls, orders, hand-overs, emails and answers in the chats |
| `app/services/zones.py` | What time it is for a caller abroad, from the dialling code |
| `app/services/activity.py` | "Happening now" on the website's About page: recent calls, orders and call backs, without naming customers |
| `app/services/busy_line.py` | Every line busy: the caller is promised a call back, and Fin rings them when a line comes free |
| `migrations/` | `001_schema.sql` tables, `002_seed.sql` reference data, `003_demo.sql` sample data |

## A normal phone line (Twilio, optional)

The app needs none of this. It adds a number that people can ring from any phone, answered by Fin with Claude.

1. Buy a voice number in Twilio and finish the ConversationRelay onboarding in the Twilio Console (Voice > ConversationRelay).
2. Set `PUBLIC_API_URL` to the public **https** address of this API. Twilio needs `wss://` for the live conversation.
3. In the number's settings, set "A call comes in" to Webhook, `POST https://YOUR-API/api/voice/incoming`.
4. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `OWNER_PHONE` (where hand-overs and alerts ring) and `ANTHROPIC_API_KEY`.

Fin follows the rules on the dashboard's Agent screen. When a rule says a person should take over, the call is put through to `OWNER_PHONE` during opening hours, and otherwise Fin promises a call back. Pausing Fin sends new calls straight to the owner, or to voicemail when there is no owner phone. Each call's transcript, details and summary appear under Calls.

Fin talks to five callers at once, as the Live screen shows. A sixth caller hears that every line is busy and that Fin will ring them back within 10 minutes, and the Live screen counts who is waiting. Every 30 seconds the server rings the callers who have waited longest, one per free line, from `TWILIO_PHONE_NUMBER`; when they pick up, Fin takes the call as it does an incoming one and knows it is a call back. A voicemail gets a short message. After three tries a few minutes apart, after half an hour without a free line, or when Fin is paused, the call back goes to the inbox for a person and the owner is alerted as chosen in Settings > Alerts. A caller who hid their number is asked to ring again instead. A caller who rings again and gets through is not rung back.

## Claude

The typed chat, the notes after a call and Fin on a Twilio line use `claude-opus-5-5` at `low` effort, so replies stay quick. Without a Claude key, Grok writes the chat and the notes. Server-side fallbacks are on (`ANTHROPIC_FALLBACKS=true`): if Claude declines a request, a fallback model answers instead. Set it to `false` to turn that off.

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

The tests replace Twilio, Claude, Grok, AssemblyAI, ElevenLabs, Google and Expo with stand-ins, so they run without keys and call nobody.
