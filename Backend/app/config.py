"""Settings, read from environment variables (or a .env file next to the Backend folder)."""
from functools import lru_cache
from urllib.parse import urlsplit

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # Database (Neon gives you a postgresql:// connection string with sslmode=require)
    database_url: str = "postgresql://postgres@localhost:5432/deepwork"

    # Signs dashboard sessions. Use a long random string in production.
    secret_key: str = "change-me"
    session_hours: int = 12

    # Where the two Next.js apps run (used for CORS and for links in emails)
    site_url: str = "http://localhost:3000"
    dashboard_url: str = "http://localhost:3001"
    # The public URL of this API (used by the phone provider to reach /api/voice/...)
    public_api_url: str = "http://localhost:8000"
    extra_cors_origins: str = ""

    # First dashboard owner, created on start-up when there are no users yet
    admin_email: str = ""
    admin_password: str = ""
    admin_name: str = "Amina Khan"

    # Claude, for the website assistant and the phone agent
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-opus-5-5"
    anthropic_effort: str = "low"           # chat replies should be quick
    anthropic_fallbacks: bool = True        # server-side fallback model when a request is declined

    # Email. The dashboard connects a Gmail account (Settings > Email sending). A Resend key is the other way to send;
    # with neither, emails are saved as "Queued" and go out once one of them is set up.
    resend_api_key: str = ""
    resend_webhook_secret: str = ""
    email_from: str = "DeepWork <orders@deepwork.example>"
    owner_email: str = "owner@deepwork.example"
    smtp_host: str = "smtp.gmail.com"       # the account itself is set up in the dashboard: Settings > Email sending
    contact_email: str = "hello@deepwork.example.com"   # the address the website shows to customers

    # Phone (Twilio Voice with ConversationRelay)
    twilio_account_sid: str = ""
    twilio_auth_token: str = ""
    twilio_phone_number: str = ""           # the number customers call, e.g. +922100000000 (also sends texts)
    owner_phone: str = ""                   # where Fin transfers calls and alerts go, e.g. +923001234567
    phone_country_code: str = "92"          # for numbers typed without one, e.g. 0300 1234567 -> +92 300 1234567
    voice_tts_provider: str = "ElevenLabs"
    voice_name: str = ""                    # empty: the provider's default voice
    voice_warm: str = ""                    # optional voice for each style on the Agent screen; empty: VOICE_NAME
    voice_bright: str = ""
    voice_calm: str = ""
    voice_language: str = "en-US"
    record_calls: bool = True               # keep a recording of each call Fin answers (the greeting must say so)

    # The phone app: where it is downloaded (empty until it is in a store) and the link scheme that opens it
    app_store_url: str = ""
    play_store_url: str = ""
    app_scheme: str = "deepwork"
    # "Continue with Google" in the app: a Web application client from Google Cloud whose redirect address is
    # PUBLIC_API_URL + /api/app/auth/google/callback. Without it the app offers email only.
    google_client_id: str = ""
    google_client_secret: str = ""
    # Notifications go through Expo's push service. The token is only needed when the Expo project asks for one.
    expo_access_token: str = ""

    # Business rules
    auto_order_limit_cents: int = 500_000   # orders above $5,000 need a person
    timezone: str = "Asia/Karachi"

    @field_validator("database_url")
    @classmethod
    def _plain_scheme(cls, v: str) -> str:
        # psycopg wants postgresql://; some providers hand out postgres:// or SQLAlchemy URLs
        for prefix in ("postgresql+psycopg://", "postgresql+psycopg2://", "postgres://"):
            if v.startswith(prefix):
                return "postgresql://" + v[len(prefix):]
        return v

    @property
    def cors_origins(self) -> list[str]:
        out = [self.site_url, self.dashboard_url]
        out += [o.strip() for o in self.extra_cors_origins.split(",") if o.strip()]
        return [o.rstrip("/") for o in out if o]

    @property
    def llm_enabled(self) -> bool:
        return bool(self.anthropic_api_key)

    @property
    def google_enabled(self) -> bool:
        return bool(self.google_client_id and self.google_client_secret)

    @property
    def local(self) -> bool:
        """This server runs on a developer's own machine."""
        return urlsplit(self.public_api_url).hostname in ("localhost", "127.0.0.1", "::1")

    @property
    def voice_enabled(self) -> bool:
        return bool(self.twilio_account_sid and self.twilio_auth_token)

    @property
    def phone_alerts_enabled(self) -> bool:
        return self.voice_enabled and bool(self.twilio_phone_number and self.owner_phone)


@lru_cache
def get_settings() -> Settings:
    return Settings()
