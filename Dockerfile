# Builds the React page, then runs the relay (FastAPI) serving API + page on port 8000.
FROM node:22-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.9.5 /uv /bin/uv
WORKDIR /app/relay
COPY relay/pyproject.toml relay/uv.lock ./
RUN uv sync --frozen --no-dev
COPY relay/ ./
COPY --from=web /web/dist /app/web/dist
ENV RELAY_WEB_DIST=/app/web/dist
EXPOSE 8000
CMD ["sh", "-c", "uv run --no-dev alembic upgrade head && uv run --no-dev uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers"]
