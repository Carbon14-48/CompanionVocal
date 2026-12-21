"""Integration tests run the real app against a real PostgreSQL database.

Database: RELAY_TEST_DATABASE_URL (default: the compagnon_test DB of docker-compose).
The schema is built with the Alembic migrations, so they are tested too.
"""

import asyncio
import os
from collections.abc import Iterator
from dataclasses import dataclass

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.config import Settings
from app.db import make_engine
from app.main import create_app
from app.provisioning import create_device

TEST_DB_URL = os.environ.get(
    "RELAY_TEST_DATABASE_URL",
    "postgresql+asyncpg://compagnon:compagnon@localhost:5432/compagnon_test",
)
TABLES = "alerts, messages, reminders, device_settings, device_members, devices, users"


async def _check_db() -> None:
    engine = make_engine(TEST_DB_URL)
    try:
        async with engine.connect() as conn:
            await conn.execute(text("select 1"))
    finally:
        await engine.dispose()


async def _truncate() -> None:
    engine = make_engine(TEST_DB_URL)
    try:
        async with engine.begin() as conn:
            await conn.execute(text(f"TRUNCATE {TABLES} CASCADE"))
    finally:
        await engine.dispose()


@pytest.fixture(scope="session", autouse=True)
def migrated_db() -> None:
    try:
        asyncio.run(_check_db())
    except Exception as e:  # pragma: no cover - environment problem, not a test failure
        pytest.exit(
            f"Test database unreachable at {TEST_DB_URL!r} ({e}).\n"
            "Start it with `docker compose up -d db` or set RELAY_TEST_DATABASE_URL.",
            returncode=2,
        )
    cfg = Config(os.path.join(os.path.dirname(__file__), "..", "..", "alembic.ini"))
    cfg.set_main_option("sqlalchemy.url", TEST_DB_URL)
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")


@pytest.fixture
def client() -> Iterator[TestClient]:
    asyncio.run(_truncate())
    app = create_app(Settings(database_url=TEST_DB_URL, web_dist=None))
    with TestClient(app) as c:
        yield c


@dataclass
class User:
    id: str
    email: str
    token: str

    @property
    def headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.token}"}


@dataclass
class Box:
    id: str
    token: str
    pairing_code: str

    @property
    def ws_headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.token}"}


@pytest.fixture
def register(client):
    def _register(name: str = "Camille", email: str | None = None) -> User:
        email = email or f"{name.lower()}@example.com"
        r = client.post(
            "/api/auth/register",
            json={"email": email, "password": "motdepasse1", "display_name": name},
        )
        assert r.status_code == 201, r.text
        body = r.json()
        return User(id=body["user"]["id"], email=email, token=body["access_token"])

    return _register


@pytest.fixture
def make_box():
    def _make(first_name: str = "Jeanne") -> Box:
        info = asyncio.run(create_device(first_name, None, TEST_DB_URL))
        return Box(id=info["device_id"], token=info["token"], pairing_code=info["pairing_code"])

    return _make


@pytest.fixture
def linked(client, register, make_box):
    """A relative (Camille) linked as owner to Jeanne's box."""
    user = register("Camille")
    box = make_box("Jeanne")
    r = client.post(
        "/api/devices/link", json={"pairing_code": box.pairing_code}, headers=user.headers
    )
    assert r.status_code == 201, r.text
    return user, box


def receive_until(ws, type_: str, limit: int = 10) -> dict:
    """Read events from a test WebSocket until one of the given type arrives."""
    for _ in range(limit):
        event = ws.receive_json()
        if event.get("type") == type_:
            return event
    raise AssertionError(f"no {type_!r} event received")
