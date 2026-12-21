from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration, read from environment variables (or relay/.env)."""

    model_config = SettingsConfigDict(env_file=".env", env_prefix="RELAY_", extra="ignore")

    database_url: str = "postgresql+asyncpg://compagnon:compagnon@localhost:5432/compagnon"
    jwt_secret: str = "dev-secret-change-me-in-production-please"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 12
    cors_origins: list[str] = ["http://localhost:5173"]
    # Built React app served by FastAPI in production (None or missing dir = API only).
    web_dist: Path | None = Path(__file__).resolve().parents[2] / "web" / "dist"


@lru_cache
def get_settings() -> Settings:
    return Settings()
