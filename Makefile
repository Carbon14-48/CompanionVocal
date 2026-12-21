# Compagnon Vocal – relay server + page des proches.
# Needs: docker (PostgreSQL), uv (Python), node/npm.
# Point at another PostgreSQL with: make test TEST_DB=... E2E_DB=...

DB_HOST ?= localhost:5432
TEST_DB ?= postgresql+asyncpg://compagnon:compagnon@$(DB_HOST)/compagnon_test
E2E_DB  ?= postgresql+asyncpg://compagnon:compagnon@$(DB_HOST)/compagnon_e2e

.PHONY: install db migrate dev-api dev-web device fake-box lint test test-unit test-int test-e2e

install:            ## install Python + JS dependencies and the e2e browser
	cd relay && uv sync
	cd web && npm ci && npx playwright install chromium

db:                 ## start PostgreSQL (creates compagnon, compagnon_test, compagnon_e2e)
	docker compose up -d --wait db

migrate: db         ## apply database migrations to the development database
	cd relay && uv run alembic upgrade head

dev-api: migrate    ## relay API on :8000 (auto-reload)
	cd relay && uv run uvicorn app.main:app --reload --port 8000

dev-web:            ## page des proches on :5173 (proxies /api and /ws to :8000)
	cd web && npm run dev

device:             ## create a box: make device NAME=Jeanne
	cd relay && uv run python scripts/create_device.py "$(or $(NAME),Jeanne)"

fake-box:           ## simulate the Pi: make fake-box TOKEN=...
	cd relay && uv run python scripts/fake_box.py "$(TOKEN)"

lint:
	cd relay && uv run ruff check . && uv run ruff format --check .
	cd web && npm run lint && npx tsc -b

test-unit:          ## backend + frontend unit tests (no database needed)
	cd relay && uv run pytest tests/unit -q
	cd web && npm test

test-int:           ## backend integration tests against PostgreSQL
	cd relay && RELAY_TEST_DATABASE_URL=$(TEST_DB) uv run pytest tests/integration -q

test-e2e:           ## Playwright end-to-end tests (builds the page, starts the relay)
	cd web && E2E_DATABASE_URL=$(E2E_DB) npm run test:e2e

test: lint test-unit test-int test-e2e
