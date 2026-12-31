-- DeepWork database schema (PostgreSQL / Neon).
-- Times are stored in UTC (timestamptz); the apps show them in Pakistan time (Asia/Karachi).

CREATE TABLE IF NOT EXISTS schema_migrations (
  name        text PRIMARY KEY,
  checksum    text,
  applied_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum text;

-- Team members who can sign in to the dashboard.
CREATE TABLE IF NOT EXISTS users (
  id               bigserial PRIMARY KEY,
  email            text NOT NULL UNIQUE,
  name             text NOT NULL,
  role             text NOT NULL DEFAULT 'Staff' CHECK (role IN ('Owner', 'Staff', 'Viewer')),  -- Viewer: can look, cannot change
  password_hash    text NOT NULL,
  failed_logins    integer NOT NULL DEFAULT 0,
  locked_until     timestamptz,
  last_login_at    timestamptz,
  notes_read_at    timestamptz,                          -- notifications seen up to here
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- The catalogue: every service Fin and the website can sell.
CREATE TABLE IF NOT EXISTS services (
  id               bigserial PRIMARY KEY,
  code             text NOT NULL UNIQUE,                 -- e.g. WEB-001
  name             text NOT NULL,
  area             text NOT NULL,                        -- Development, AI, Data, Video, Animation, Design, More
  price_cents      integer,                              -- NULL means "quote"
  price_label      text NOT NULL,                        -- what people see, e.g. "$450" or "Quote"
  days             integer,                              -- typical delivery in days
  availability     text NOT NULL DEFAULT 'available' CHECK (availability IN ('available', 'limited', 'paused')),
  sort             integer NOT NULL DEFAULT 0,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE IF NOT EXISTS order_number_seq START 61;
CREATE SEQUENCE IF NOT EXISTS call_ref_seq START 108;        -- c_0108, ...
CREATE SEQUENCE IF NOT EXISTS escalation_ref_seq START 17;  -- e_0017, ...

CREATE TABLE IF NOT EXISTS orders (
  id               bigserial PRIMARY KEY,
  number           text NOT NULL UNIQUE,                 -- DW-2026-0042
  customer_name    text NOT NULL,
  email            text,
  phone            text,
  business         text,
  source           text NOT NULL CHECK (source IN ('Phone', 'Website', 'Email')),
  status           text NOT NULL DEFAULT 'New'
                   CHECK (status IN ('New', 'Needs review', 'Confirmed', 'In progress', 'In review', 'Delivered', 'Cancelled')),
  review_reason    text NOT NULL DEFAULT '',
  paid_state       smallint NOT NULL DEFAULT 0 CHECK (paid_state BETWEEN 0 AND 2),  -- 0 none, 1 deposit, 2 in full
  payment_method   text NOT NULL DEFAULT 'Bank transfer',
  coordinator      text NOT NULL DEFAULT '',             -- the owner's name, set when the order is created
  due_date         date,
  headline         text,                                 -- custom tracking headline (optional)
  call_ref         text,
  brief            jsonb NOT NULL DEFAULT '{}'::jsonb,   -- answers from the "start a project" form
  demo             boolean NOT NULL DEFAULT false,       -- sample data from the design; see scripts/clear_demo.py
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_created_idx ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status);

CREATE TABLE IF NOT EXISTS order_items (
  id               bigserial PRIMARY KEY,
  order_id         bigint NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  position         integer NOT NULL DEFAULT 0,
  name             text NOT NULL,
  price_cents      integer                               -- NULL means "quote"
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (order_id);

-- Everything that happened to an order: created, moved between stages, notes, emails.
CREATE TABLE IF NOT EXISTS order_events (
  id               bigserial PRIMARY KEY,
  order_id         bigint NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  kind             text NOT NULL,                        -- created, status, note (the customer sees it), payment
  from_status      text,
  to_status        text,
  text             text NOT NULL,
  actor            text NOT NULL DEFAULT 'Fin',
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_events_order_idx ON order_events (order_id, created_at);

-- Phone calls answered by Fin.
CREATE TABLE IF NOT EXISTS calls (
  id               bigserial PRIMARY KEY,
  ref              text NOT NULL UNIQUE,                 -- c_0102 (or the phone provider's call id)
  provider_sid     text UNIQUE,
  started_at       timestamptz NOT NULL DEFAULT now(),
  ended_at         timestamptz,
  status           text NOT NULL DEFAULT 'ended' CHECK (status IN ('live', 'ended')),
  caller_phone     text NOT NULL DEFAULT 'Unknown',
  caller_name      text,                                 -- known customer name, if any
  duration_sec     integer NOT NULL DEFAULT 0,
  outcome          text NOT NULL DEFAULT 'Question answered',
  order_number     text,
  escalation_ref   text,
  title            text NOT NULL DEFAULT '',
  topics           text[] NOT NULL DEFAULT '{}',
  sentiment        integer[] NOT NULL DEFAULT '{}',
  summary          text NOT NULL DEFAULT '',
  transcript       jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [["00:02","a","text"], ["00:15","t","tool(...)","result"], ...]
  facts            jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [["Name","Sana Malik","00:31"], ...]
  agent_version    text NOT NULL DEFAULT 'Fin, version 7',
  analysis         jsonb NOT NULL DEFAULT '{}'::jsonb,   -- review data: pins, checks, reply times, notes, whispers
  demo             boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS calls_started_idx ON calls (started_at DESC);

-- Calls or chats that Fin handed to a person.
CREATE TABLE IF NOT EXISTS escalations (
  id               bigserial PRIMARY KEY,
  ref              text NOT NULL UNIQUE,                 -- e_0016
  rule             text NOT NULL,                        -- E7
  answered         boolean NOT NULL DEFAULT false,       -- someone answered the transfer
  callback_promised boolean NOT NULL DEFAULT false,
  order_number     text,
  reason           text NOT NULL,
  customer_name    text NOT NULL,
  phone            text NOT NULL DEFAULT '',
  status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'taken', 'resolved')),
  call_ref         text,
  data             jsonb NOT NULL DEFAULT '{}'::jsonb,   -- short, summary, quote, timeline and suggestion shown in the dashboard
  created_at       timestamptz NOT NULL DEFAULT now(),
  resolved_at      timestamptz,
  resolved_by      text,
  resolution       text,
  demo             boolean NOT NULL DEFAULT false
);

-- Messages for the team: website forms, call-back requests, emails.
CREATE TABLE IF NOT EXISTS inbox_messages (
  id               bigserial PRIMARY KEY,
  kind             text NOT NULL,                        -- Call back, Web form, Email, Brief
  name             text NOT NULL,
  email            text,
  phone            text,
  contact          text NOT NULL DEFAULT '',             -- how to reach them, as shown
  body             text NOT NULL,
  facts            jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [["About","Business Dashboard"], ...]
  replies          jsonb NOT NULL DEFAULT '[]'::jsonb,   -- suggested replies
  data             jsonb NOT NULL DEFAULT '{}'::jsonb,
  status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'archived')),
  order_number     text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  handled_at       timestamptz,
  handled_by       text,
  demo             boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS inbox_created_idx ON inbox_messages (created_at DESC);

-- Booked call-back slots (one booking per slot).
CREATE TABLE IF NOT EXISTS callbacks (
  id               bigserial PRIMARY KEY,
  name             text NOT NULL,
  phone            text NOT NULL,
  topic            text NOT NULL DEFAULT '',
  slot_at          timestamptz NOT NULL,
  source           text NOT NULL DEFAULT 'website',      -- website, assistant, contact, phone
  status           text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'done', 'cancelled')),
  inbox_id         bigint REFERENCES inbox_messages (id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  demo             boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX IF NOT EXISTS callbacks_slot_booked_uq ON callbacks (slot_at) WHERE status = 'booked';
-- When the caller was texted that the call is coming (an hour before).
ALTER TABLE callbacks ADD COLUMN IF NOT EXISTS reminded_at timestamptz;

-- What Fin knows: documents and the questions it could not answer.
CREATE TABLE IF NOT EXISTS knowledge_docs (
  id               bigserial PRIMARY KEY,
  title            text NOT NULL,
  kind             text NOT NULL DEFAULT 'Other',        -- Policy, FAQ, Company, Other
  status           text NOT NULL DEFAULT 'Live'
                   CHECK (status IN ('Live', 'Needs approval', 'Indexing', 'Archived', 'Rejected')),
  body             text NOT NULL DEFAULT '',
  chunks           integer NOT NULL DEFAULT 0,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS knowledge_gaps (
  id               bigserial PRIMARY KEY,
  question         text NOT NULL,
  asked            integer NOT NULL DEFAULT 1,
  note             text NOT NULL DEFAULT '',
  suggestion       text NOT NULL DEFAULT '',
  status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'dismissed')),
  created_at       timestamptz NOT NULL DEFAULT now(),
  demo             boolean NOT NULL DEFAULT false
);
ALTER TABLE knowledge_gaps ADD COLUMN IF NOT EXISTS answered_at timestamptz;

-- Every email the system sent or tried to send.
CREATE TABLE IF NOT EXISTS email_log (
  id               bigserial PRIMARY KEY,
  kind             text NOT NULL,                        -- Customer confirmation, Owner: new quote request, ...
  to_email         text NOT NULL,
  ref              text,                                 -- order number or escalation ref
  status           text NOT NULL DEFAULT 'Queued' CHECK (status IN ('Queued', 'Sent', 'Delivered', 'Retrying', 'Bounced')),
  subject          text NOT NULL,
  body             text NOT NULL,
  cta              text NOT NULL DEFAULT '',
  html             text,                                 -- the rendered email, so a retry sends the same thing
  provider_id      text,
  attempts         integer NOT NULL DEFAULT 0,
  last_error       text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  sent_at          timestamptz,
  next_attempt_at  timestamptz,
  demo             boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS email_log_created_idx ON email_log (created_at DESC);

-- Settings edited in the dashboard: agent, website, business.
CREATE TABLE IF NOT EXISTS app_settings (
  key              text PRIMARY KEY,
  value            jsonb NOT NULL,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       text
);

-- Website chat with Fin.
CREATE TABLE IF NOT EXISTS chat_sessions (
  id               uuid PRIMARY KEY,
  page             text NOT NULL DEFAULT '',
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id               bigserial PRIMARY KEY,
  session_id       uuid NOT NULL REFERENCES chat_sessions (id) ON DELETE CASCADE,
  role             text NOT NULL CHECK (role IN ('user', 'assistant')),
  content          text NOT NULL,
  source           text NOT NULL DEFAULT 'model',        -- model, rules
  rating           smallint,                             -- 1 helpful, -1 not helpful
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_messages_session_idx ON chat_messages (session_id, id);

-- Website visits: one row per page view, updated by the page while it stays open. No cookies:
-- the browser keeps a random visitor id, and nothing here says who the visitor is.
CREATE TABLE IF NOT EXISTS site_visits (
  id               bigserial PRIMARY KEY,
  view_id          text NOT NULL UNIQUE,                 -- made by the browser for each page view
  visitor_id       text NOT NULL,                        -- random, kept in the browser
  page             text NOT NULL,                        -- Home, Services, Pricing, ...
  path             text NOT NULL,
  depth            smallint NOT NULL DEFAULT 0,          -- how much of the page they saw, 0 to 100
  calls            smallint NOT NULL DEFAULT 0,          -- taps on the phone number from this page
  started_at       timestamptz NOT NULL DEFAULT now(),
  last_seen_at     timestamptz NOT NULL DEFAULT now(),
  demo             boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS site_visits_seen_idx ON site_visits (last_seen_at);
CREATE INDEX IF NOT EXISTS site_visits_started_idx ON site_visits (started_at);

-- Columns added after the first release (safe to run again).
ALTER TABLE users ADD COLUMN IF NOT EXISTS notes_read_at timestamptz;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS analysis jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE email_log ADD COLUMN IF NOT EXISTS html text;
ALTER TABLE email_log ADD COLUMN IF NOT EXISTS delivered_at timestamptz;
ALTER TABLE email_log ADD COLUMN IF NOT EXISTS failed_at timestamptz;
ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS demo boolean NOT NULL DEFAULT false;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('Owner', 'Staff', 'Viewer'));
-- No design names as defaults (databases made before this change too), and the design's sample documents are marked demo.
ALTER TABLE orders ALTER COLUMN coordinator SET DEFAULT '';
ALTER TABLE knowledge_docs ALTER COLUMN updated_by SET DEFAULT '';
ALTER TABLE knowledge_docs ADD COLUMN IF NOT EXISTS demo boolean NOT NULL DEFAULT false;

-- Callers who rang while every line was busy. Fin rings them back when a line is free (app/services/busy_line.py);
-- if it can't reach them, the call back goes to the inbox for a person.
CREATE TABLE IF NOT EXISTS busy_callbacks (
  id               bigserial PRIMARY KEY,
  phone            text NOT NULL,                        -- the number to ring, +923001234567
  name             text,                                 -- known customer name, if any
  incoming_sid     text UNIQUE,                          -- the call that found every line busy
  status           text NOT NULL DEFAULT 'waiting'
                   CHECK (status IN ('waiting', 'calling', 'done', 'handed', 'cancelled')),
  attempts         integer NOT NULL DEFAULT 0,
  call_sid         text,                                 -- Fin's latest call back
  call_ref         text,                                 -- the call record, once the caller picked up
  last_attempt_at  timestamptz,
  inbox_id         bigint REFERENCES inbox_messages (id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  demo             boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS busy_callbacks_status_idx ON busy_callbacks (status, created_at);

-- ---------------------------------------------------------------- the phone app, Gmail and calls in the app

-- Which email of the setup screen's list this is (confirm, receipt, ...) and what sent it (gmail or resend).
ALTER TABLE email_log ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT '';
ALTER TABLE email_log ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS email_log_provider_idx ON email_log (provider, sent_at);

-- People who signed in to the DeepWork app (customers; the team signs in to the dashboard through "users").
CREATE TABLE IF NOT EXISTS app_users (
  id               bigserial PRIMARY KEY,
  email            text NOT NULL UNIQUE,                 -- lower case; proven by a code or by Google
  name             text NOT NULL DEFAULT '',             -- what Fin calls them
  business         text NOT NULL DEFAULT '',
  phone            text NOT NULL DEFAULT '',             -- only if they gave one, for a normal phone call back
  google_sub       text UNIQUE,                          -- their Google account, if they used it
  settings         jsonb NOT NULL DEFAULT '{}'::jsonb,   -- language, speaking speed, captions, recordings, updates, news
  updates_seen_at  timestamptz NOT NULL DEFAULT now(),   -- order updates seen up to here (the dot on the bell)
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_seen_at     timestamptz NOT NULL DEFAULT now(),
  demo             boolean NOT NULL DEFAULT false
);

-- One row per phone that is signed in. Only a hash of the token is kept, so the table can't be used to sign in.
CREATE TABLE IF NOT EXISTS app_sessions (
  id               bigserial PRIMARY KEY,
  user_id          bigint NOT NULL REFERENCES app_users (id) ON DELETE CASCADE,
  token_hash       text NOT NULL UNIQUE,
  device           text NOT NULL DEFAULT '',
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_used_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS app_sessions_user_idx ON app_sessions (user_id);

-- Six-digit codes sent by email to sign in (hashed, ten minutes, a few tries).
CREATE TABLE IF NOT EXISTS app_codes (
  id               bigserial PRIMARY KEY,
  email            text NOT NULL,
  code_hash        text NOT NULL,
  tries            integer NOT NULL DEFAULT 0,
  used             boolean NOT NULL DEFAULT false,
  expires_at       timestamptz NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS app_codes_email_idx ON app_codes (email, created_at DESC);

-- "Continue with Google" in progress: from the tap in the app, through Google, back to the app.
CREATE TABLE IF NOT EXISTS app_google (
  state_hash       text PRIMARY KEY,
  challenge        text NOT NULL,                        -- SHA-256 of a secret only this phone has
  return_to        text NOT NULL,                        -- the app's own link, for example deepwork://auth
  code_hash        text UNIQUE,                          -- set once Google said yes; swapped for a session once
  user_id          bigint REFERENCES app_users (id) ON DELETE CASCADE,
  created_at       timestamptz NOT NULL DEFAULT now()
);

-- Where to send notifications: one row per phone.
CREATE TABLE IF NOT EXISTS app_push (
  token            text PRIMARY KEY,                     -- ExponentPushToken[...]
  user_id          bigint NOT NULL REFERENCES app_users (id) ON DELETE CASCADE,
  platform         text NOT NULL DEFAULT '',
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS app_push_user_idx ON app_push (user_id);

-- Notifications to those phones, written together with the change they tell about and sent right after.
CREATE TABLE IF NOT EXISTS app_pushes (
  id               bigserial PRIMARY KEY,
  user_id          bigint NOT NULL REFERENCES app_users (id) ON DELETE CASCADE,
  kind             text NOT NULL,                        -- update, message, reminder, call
  title            text NOT NULL,
  body             text NOT NULL,
  link             text NOT NULL DEFAULT '',             -- the screen it opens
  tries            integer NOT NULL DEFAULT 0,
  next_try_at      timestamptz NOT NULL DEFAULT now(),
  good_until       timestamptz NOT NULL,                 -- not worth sending after this
  sent_at          timestamptz,
  tickets          jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [[Expo's id, phone]], until its receipt is read
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS app_pushes_due_idx ON app_pushes (next_try_at) WHERE sent_at IS NULL;
CREATE INDEX IF NOT EXISTS app_pushes_user_idx ON app_pushes (user_id);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS user_id bigint REFERENCES app_users (id) ON DELETE SET NULL;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS amount text NOT NULL DEFAULT '';      -- "12 minutes", where the price is for more than one
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_source_check;
ALTER TABLE orders ADD CONSTRAINT orders_source_check CHECK (source IN ('Phone', 'Website', 'Email', 'App'));
CREATE INDEX IF NOT EXISTS orders_user_idx ON orders (user_id) WHERE user_id IS NOT NULL;

ALTER TABLE calls ADD COLUMN IF NOT EXISTS user_id bigint REFERENCES app_users (id) ON DELETE SET NULL;
ALTER TABLE calls ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'phone';      -- phone, or app
ALTER TABLE calls ADD COLUMN IF NOT EXISTS draft jsonb NOT NULL DEFAULT '{}'::jsonb;   -- the order Fin wrote down in the app, until it is sent
ALTER TABLE calls ADD COLUMN IF NOT EXISTS rating smallint;                            -- 1 to 5 stars, given in the app
CREATE INDEX IF NOT EXISTS calls_user_idx ON calls (user_id, started_at DESC) WHERE user_id IS NOT NULL;

-- The sound of calls made in the app (calls on the phone line stay with the phone provider). Deleted after 30 days,
-- or when the caller deletes it.
CREATE TABLE IF NOT EXISTS call_audio (
  call_ref         text PRIMARY KEY,
  mp3              bytea NOT NULL,
  secs             integer NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE callbacks ADD COLUMN IF NOT EXISTS user_id bigint REFERENCES app_users (id) ON DELETE SET NULL;
ALTER TABLE callbacks ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE callbacks ADD COLUMN IF NOT EXISTS call_ref text;                          -- booked during this call
ALTER TABLE callbacks ADD COLUMN IF NOT EXISTS way text NOT NULL DEFAULT 'phone';      -- phone, or app
ALTER TABLE callbacks ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';
ALTER TABLE callbacks ADD COLUMN IF NOT EXISTS emailed_at timestamptz;                 -- the reminder email an hour before
ALTER TABLE callbacks ADD COLUMN IF NOT EXISTS pushed_at timestamptz;                  -- the app's reminder 15 minutes before
CREATE INDEX IF NOT EXISTS callbacks_user_idx ON callbacks (user_id, slot_at) WHERE user_id IS NOT NULL;

-- App download links people asked the website for, so nobody can be flooded with them.
CREATE TABLE IF NOT EXISTS app_links (
  id               bigserial PRIMARY KEY,
  sent_to          text NOT NULL,                        -- an email address or a phone number
  way              text NOT NULL CHECK (way IN ('email', 'text')),
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS app_links_sent_idx ON app_links (sent_to, created_at);

ALTER TABLE chat_sessions ADD COLUMN IF NOT EXISTS user_id bigint REFERENCES app_users (id) ON DELETE CASCADE;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS extra jsonb;                        -- the card or button under a reply, in the app
CREATE INDEX IF NOT EXISTS chat_sessions_user_idx ON chat_sessions (user_id) WHERE user_id IS NOT NULL;

-- The app account an email to the team is about. Its saved copy goes when the account is deleted.
ALTER TABLE email_log ADD COLUMN IF NOT EXISTS user_id bigint REFERENCES app_users (id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS email_log_user_idx ON email_log (user_id) WHERE user_id IS NOT NULL;
