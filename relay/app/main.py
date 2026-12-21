from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import Settings, get_settings
from app.db import make_engine, make_sessionmaker
from app.errors import ApiError, install_handlers
from app.hub import Hub
from app.routers import alerts, auth, devices, messages, reminders, settings, ws


def create_app(config: Settings | None = None) -> FastAPI:
    config = config or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        # Created inside the running loop, so tests and the server each get their own pool.
        engine = make_engine(config.database_url)
        app.state.engine = engine
        app.state.sessionmaker = make_sessionmaker(engine)
        app.state.hub = Hub()
        yield
        await engine.dispose()

    app = FastAPI(title="Compagnon Vocal – relais", lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.cors_origins,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["Authorization", "Content-Type"],
    )
    install_handlers(app)

    for module in (auth, devices, messages, reminders, settings, alerts, ws):
        app.include_router(module.router)

    @app.get("/api/health")
    async def health() -> dict:
        return {"status": "ok"}

    @app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    async def api_not_found(path: str):
        raise ApiError(404, "not_found")

    if config.web_dist and (config.web_dist / "index.html").is_file():
        _serve_spa(app, config.web_dist)
    return app


def _serve_spa(app: FastAPI, dist: Path) -> None:
    """Serve the built React app; unknown paths fall back to index.html (client routing)."""
    app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")
    index = dist / "index.html"
    root = dist.resolve()

    @app.get("/{path:path}", include_in_schema=False)
    async def spa(path: str):
        candidate = (dist / path).resolve()
        if path and candidate.is_file() and candidate.is_relative_to(root):
            return FileResponse(candidate)
        return FileResponse(index)


app = create_app()
