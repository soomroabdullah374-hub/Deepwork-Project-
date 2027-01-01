# What differs from the design

The website, the dashboard and the app follow the design file screen by screen. This page lists what was added or changed and why,
and which of the design's own texts have to be replaced before customers read them.

## Replace before you go public

These are the design's sample texts. Visitors will take them for the truth.

| What | Where |
|---|---|
| Nine projects with their clients, prices and days | `Webapp/components/Work.jsx`, "Recent work" in `Webapp/components/Main.jsx`, `App/src/data/work.ts` |
| The team of seven, and the studio's history since 2021 | `Webapp/components/About.jsx`, `App/src/app/(tabs)/about.tsx` |
| The address in Clifton, Karachi | Search for "Clifton" in `Webapp/components` and `App/src` |
| The documents Fin answers from | The dashboard's Knowledge screen |
| Privacy and Terms. They say what the code does, and no lawyer has read them | `Webapp/components/site/Legal.jsx` |

## Where the design says two things

Both are built as drawn. Decide which one is right.

- **Recordings.** The website says 90 days, the app says 30. The server does both: phone calls 90 days, calls in the app 30.
- **Paying.** The app's About screen says "Bank transfer or card". The website and Fin say bank transfer.

## Changed on purpose

- **No Chroma.** A note in the design names it for the knowledge base. Fin reads the whole knowledge base before every answer, and the
  search on the dashboard runs in the same Postgres database, so there is no second database to pay for and keep in step.
- **"To Sana Malik" instead of "Opened by Sana Malik"** under "As it happens" on the Overview: Gmail does not report when an email is opened.
- **Store buttons** say that the app is not in that store yet, until `APP_STORE_URL` and `PLAY_STORE_URL` are set on the server.
- **The design's sample phone number** is shown nowhere. Type your own on the dashboard's Website screen, and the footer and the Contact
  page show it.
- **"Continue with Google"** appears in the app once the server has the Google keys. Until then there is the code by email.
- **The quick brief form** (`Webapp/components/QuickBrief.jsx`) is built and works, but no page of the design uses it, so it is on no page.
- **"Get app" on the Contact page** has its text in the middle of the button. In the design file it sticks to the top edge.

## Added, because the design has no screen for it

- **Website:** the Privacy and Terms pages behind the footer's links.
- **Dashboard:** the card for answering, joining and ending calls in the app; notes, payments and the brief on an order; the small forms
  for changing the month's goal and the call minutes.
- **App:** typing the email address and the code; an incoming call from the team; a call that cannot start; answers from the team in the
  chat, and sending a message again; paused services; cancelled orders, and order numbers that belong to somebody else; call backs that
  are already booked; the note that notifications are off; changing and deleting the account; all past calls.

## Good to know

- **The app has not run on a real phone yet**, only in the browser preview and in tests. Calls need one: the sound, the locked screen,
  changing from Wi-Fi to mobile data.
- **A booked call back** can be moved in the app but not cancelled. The design only has "Change the time".
- **Updates by WhatsApp** are a wish the team sees on the order. The system sends updates in the app and by email, not by WhatsApp.
- **The email with the summary of a call** goes out for calls of 15 seconds and longer, when the customer's address is known.
- **Urdu.** Fin writes its own Urdu, but some sentences are fixed (greeting, goodbye, "one moment", the example questions on the call
  screen). Let a native speaker read them once: `Backend/app/services/app_prompt.py`, `Backend/app/services/assistant.py` and
  `App/src/app/call/index.tsx`.
- **Apple** may ask for "Sign in with Apple" when an app offers Google sign-in. It is not built. Without the Google keys the question
  does not come up.
