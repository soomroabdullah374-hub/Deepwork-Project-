"""Tests run against a real Postgres database. Point TEST_DATABASE_URL at an empty database you can throw away:

    TEST_DATABASE_URL=postgresql://postgres@localhost:5432/deepwork_test pytest

The schema, reference data and sample data are loaded fresh at the start of the run.
"""
import os

import pytest

TEST_DB = os.environ.get("TEST_DATABASE_URL")
if TEST_DB:
    os.environ["DATABASE_URL"] = TEST_DB
os.environ.setdefault("SECRET_KEY", "test-secret-key-that-is-long-enough-0123456789")
for k in ("ANTHROPIC_API_KEY", "RESEND_API_KEY", "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "OWNER_PHONE", "TWILIO_PHONE_NUMBER",
          "ASSEMBLYAI_API_KEY", "XAI_API_KEY", "ELEVENLABS_API_KEY", "APP_STORE_URL", "PLAY_STORE_URL", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "EXPO_ACCESS_TOKEN"):
    os.environ[k] = ""
os.environ["ADMIN_EMAIL"] = "owner@test.example"
os.environ["ADMIN_PASSWORD"] = "owner-pass-123"
os.environ["PUBLIC_API_URL"] = "https://api.test.example"


def pytest_collection_modifyitems(config, items):
    if not TEST_DB:
        skip = pytest.mark.skip(reason="set TEST_DATABASE_URL to run the database tests")
        for item in items:
            item.add_marker(skip)


@pytest.fixture(scope="session", autouse=True)
def database():
    if not TEST_DB:
        yield
        return
    import pathlib

    import psycopg
    here = pathlib.Path(__file__).resolve().parent.parent / "migrations"
    with psycopg.connect(TEST_DB, autocommit=True) as conn:
        conn.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public;")
        for name in ("001_schema.sql", "002_seed.sql", "003_demo.sql"):
            conn.execute((here / name).read_text())
    yield


@pytest.fixture(scope="session")
def client(database):
    from fastapi.testclient import TestClient

    from app.main import app
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def auth(client):
    r = client.post("/api/auth/login", json={"email": "owner@test.example", "password": "owner-pass-123"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture
def settings():
    """The live settings object; changes are undone after the test."""
    from app.config import get_settings
    s = get_settings()
    saved = s.model_dump()
    yield s
    for k, v in saved.items():
        setattr(s, k, v)


@pytest.fixture(autouse=True)
def fresh_rate_limits():
    """Each test starts with empty rate limits: every test request comes from the same address."""
    from app import deps
    for limiter in vars(deps).values():
        if isinstance(limiter, deps.RateLimiter):
            limiter.hits.clear()
