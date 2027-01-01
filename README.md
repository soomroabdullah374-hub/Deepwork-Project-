# DeepWork

A studio that sells websites, AI, data, video, animation and design work, and lets **Fin**, an AI assistant, talk to its customers:
in a phone app, and in a chat on the website. The team follows and joins everything in a dashboard.

| Folder | What it is | Built with |
|---|---|---|
| [`Webapp/`](Webapp) | The website: services and prices, project requests, order tracking, call backs, the chat | Next.js |
| [`Dashboard/`](Dashboard) | For the team: live calls, orders, escalations, inbox, knowledge base, prices, Fin's voice and rules, emails | Next.js |
| [`App/`](App) | The customers' app for iPhone and Android: talk to Fin, chat, orders, call backs | React Native, Expo |
| [`Backend/`](Backend) | The server behind all three: data, calls, emails, notifications | Python, FastAPI, Postgres (Neon) |

The website, the dashboard and the app only talk to the server, and only the server talks to the database and to other companies.
Details are in [`Backend/README.md`](Backend/README.md) and [`App/README.md`](App/README.md).
What differs from the design, and why, is in [`DESIGN-NOTES.md`](DESIGN-NOTES.md).

## Start it on your computer

You need Python 3.13, Node 22 and a Postgres database (a free one from [Neon](https://neon.com) will do).

The server, on port 8000:

```bash
cd Backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
```

Fill in `DATABASE_URL`, `SECRET_KEY`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `Backend/.env`, then:

```bash
.venv/bin/python -m scripts.migrate --demo
.venv/bin/uvicorn app.main:app --port 8000
```

`--demo` fills the dashboard with the design's sample orders and calls. `.venv/bin/python -m scripts.clear_demo` takes them out again.

The website on http://localhost:3000, in a second window:

```bash
cd Webapp
npm install
npm run dev
```

The dashboard on http://localhost:3001, in a third. Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`:

```bash
cd Dashboard
npm install
npm run dev
```

The app, shown in the browser: see [`App/README.md`](App/README.md).

## Keys and accounts

Only the database is needed to start. What any other missing key switches off is said on the screens, and nothing breaks.

| What | For | Where to get it | Where it goes |
|---|---|---|---|
| Neon database | All data | [console.neon.tech](https://console.neon.tech) | Server: `DATABASE_URL` |
| AssemblyAI key | Fin hears the caller | [assemblyai.com](https://www.assemblyai.com) | Server: `ASSEMBLYAI_API_KEY` |
| Grok key (xAI) | Fin's answers, in calls and in the chat | [console.x.ai](https://console.x.ai) | Server: `XAI_API_KEY` |
| ElevenLabs key | Fin's voice | [elevenlabs.io](https://elevenlabs.io) | Server: `ELEVENLABS_API_KEY` |
| Gmail address with an app password | All emails, and the codes for signing in to the app | [App passwords](https://myaccount.google.com/apppasswords) | Dashboard: Settings > Email sending |
| Google sign-in, optional | "Continue with Google" in the app | [Google Cloud console](https://console.cloud.google.com) | Server: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Claude key, optional | Writes the chat and the notes after calls instead of Grok | [platform.claude.com](https://platform.claude.com) | Server: `ANTHROPIC_API_KEY` |
| Twilio number, optional | A normal phone number for Fin; needs the Claude key too | [twilio.com](https://www.twilio.com) | Server: `TWILIO_…`, see `Backend/README.md` |
| Expo account | Building the app, and its notifications | [expo.dev](https://expo.dev) | App: `EAS_PROJECT_ID` |
| Apple Developer, Google Play | Putting the app in the stores | [developer.apple.com](https://developer.apple.com), [play.google.com/console](https://play.google.com/console) | See `App/README.md` |

Keys never belong in this repository: `.env` files are left out of it. `.env.example` in each folder lists every setting.

## Put it online

The order matters, because each part needs the address of the one before.

1. **Database.** Make a project on Neon, in Singapore (`render.yaml` puts the server there). Copy its connection string.
2. **Server**, on [Render](https://render.com): New > Blueprint > this repository. Render reads `render.yaml` and asks for its values:
   `DATABASE_URL`, the three keys for calls, who the first owner is (`ADMIN_…`), where alerts go (`OWNER_EMAIL`) and the address
   customers see (`CONTACT_EMAIL`). For `SITE_URL` and `DASHBOARD_URL` enter the addresses the two sites are going to have, and
   correct them later if they turn out different. When it is running, `https://YOUR-SERVER/api/health` shows what is switched on.
3. **Website and dashboard**, on [Vercel](https://vercel.com): two projects from this repository, one with the root directory `Webapp`
   and one with `Dashboard`. Both get the same three settings:

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_API_URL` | The address of the server |
   | `NEXT_PUBLIC_SITE_URL` | The address of the website |
   | `NEXT_PUBLIC_DASHBOARD_URL` | The address of the dashboard |

   They are built into the pages: after changing one, deploy again.
   Vercel's free plan is for non-commercial sites only, so a studio needs its Pro plan.
4. **Check** that `SITE_URL` and `DASHBOARD_URL` on Render are exactly these addresses, with `https://` and without a slash at the end.
   Otherwise browsers are not let in.
5. **Email.** Sign in to the dashboard and connect the Gmail address under Settings > Email sending.
6. **App.** Build it as `App/README.md` says, with the server's address. Once it is in a store, set `APP_STORE_URL` and
   `PLAY_STORE_URL` on the server, and `APP_ID`, `APPLE_TEAM_ID` and `ANDROID_CERT_SHA256` on the website.

Before the first customer: replace the design's sample projects, team and address with your own, read the Privacy and Terms pages, and
read the documents on the Knowledge screen, because Fin answers from them. [`DESIGN-NOTES.md`](DESIGN-NOTES.md) says where each of them is.

## Good to know

- **An update of the server ends the calls that are going on**, and every push that changes `Backend/` is an update. The customers get
  the summary of what was said so far and can call again. Turn automatic deploys off on Render if you want to choose the moment.
- **The server is one process**, whatever the plan. Calls live in its memory.
- **The database sleeps when nobody is there**, which matters on Neon's free plan: that has a number of hours a month. A dashboard that
  stays open keeps it awake.
- **Someone asks to be deleted**: `Backend/README.md`, "What is kept, and deleting it".
- **Tests**: `Backend/README.md` and `App/README.md`. They need no keys and call nobody.
