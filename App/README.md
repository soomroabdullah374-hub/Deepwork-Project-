# DeepWork app

The phone app for DeepWork's customers, for iPhone and Android from one code base (Expo and React Native). Customers talk to
Fin over the internet, chat, send projects, follow their orders and book call backs. There is no phone number involved: a
call is a secure connection to the DeepWork API (`Backend/`).

## Try it on your computer

Start the API first (see `Backend/README.md`), then:

```bash
npm install
npm run web
```

This shows the app in a browser. The app asks port 8000 of the computer that serves it for the API, so nothing has to be
set. For the browser preview, add the preview's address (`http://localhost:8081`) to `EXTRA_CORS_ORIGINS` in the API's `.env`.

On a real phone the app needs its own build: the sound of calls is not part of the Expo Go app.

## Builds for phones

You need an [Expo account](https://expo.dev), and for the stores an Apple Developer and a Google Play Console account.

```bash
npx eas-cli login
npx eas-cli init
npx eas-cli build --profile preview --platform android
```

`init` answers with a project id: that is `EAS_PROJECT_ID` below. The last line makes an Android file that can be installed
directly. `--profile production` makes the files for the stores, `npx eas-cli submit` hands them in, and
`--profile development` makes a build for working on the app together with `npm start`.

Set these for the builds on expo.dev under the project's Environment variables (for work on your own computer: `.env.local`,
see `.env.example`):

| Name | What it is |
|---|---|
| `EXPO_PUBLIC_API_URL` | The **https** address of the API. Builds for testers and stores stop without it. |
| `EXPO_PUBLIC_SITE_URL` | The website. Its "get the app" links then open the installed app. |
| `APP_ID` | The app's id in both stores, `com.deepwork.client` if you set nothing. **It can never change after the first release.** |
| `EAS_PROJECT_ID` | From `eas-cli init`. Notifications need it. |
| `GOOGLE_SERVICES_JSON` | Android notifications: the `google-services.json` of a Firebase project, saved on expo.dev as a file variable. |

Notifications on Android also need the Firebase project's service account key, uploaded once with `npx eas-cli credentials`.
For iPhones the same command makes Apple's push key.

These belong to the app but are set elsewhere:

- **Links that open the app**, on the website (`Webapp/.env.example`): `APP_ID`, `APPLE_TEAM_ID` and `ANDROID_CERT_SHA256`.
- **Continue with Google** and the three keys for calls, on the API (`Backend/.env.example`). Without Google the app offers a
  six-digit code by email, for which the API needs an email account.
- **The download buttons** on the website: `APP_STORE_URL` and `PLAY_STORE_URL`, on the API.

## Tests

```bash
npm test
npm run check
```

`npm test` runs everything twice, as an iPhone and as an Android phone, without a phone or a server: every screen, all 28
service pages with their animations, a whole call, notifications, signing in and what each button sends. `npm run check`
checks the types. What only a real phone can show is the sound of a call: echo, the loudspeaker and earpiece, the locked
screen, and changing between Wi-Fi and mobile data.

## What is where

| Path | What it does |
|---|---|
| `src/app/` | The screens. Each file is an address: `order/[number].tsx` is `/order/DW-2026-0042`, also in links and notifications |
| `src/call/` | A call: the connection (`engine.ts`), the phone's sound (`sound.ts`, in the browser `sound.web.ts`), and ringing when the team calls |
| `src/stage/` | The animated pictures at the top of the service pages, one kind a file |
| `src/lib/` | The API, who is signed in, the prices, notifications, the calendar, wording of dates and amounts |
| `src/data/` | What the design says about the services and projects. Prices, days and availability come from the API |
| `src/ui/` | Colours, fonts, buttons, sheets and the other shared pieces |
| `app.config.ts`, `eas.json` | The app's name, icons and permissions, and the three kinds of build |

## Good to know

- A call keeps going while the phone is locked or another app is open. Android shows a notification for it.
- Changing between loudspeaker and earpiece needs Android 12 or newer. On older phones the button is greyed out.
- When the team calls a customer and the app is closed, a notification with a ringing sound arrives. It is not the phone's
  full-screen call.
- Prices, lead times and paused services follow the dashboard within a minute.
- The headings use Source Serif 4, whose letters change with their size. Phones cannot do that by themselves, so
  `assets/fonts` has four cuts made from the variable font with fontTools (`opsz` 18, 24, 30 and 37, `wght` 500 and 600,
  Latin letters). `src/ui/theme.ts` picks the cut by size. The licence is next to them.
