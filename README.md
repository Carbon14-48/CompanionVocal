# Compagnon Vocal

Voice companion for older people living alone at home (M2 PSM project, Université Marie et Louis Pasteur, 2026-2027).
The specifications are in the PDFs at the root of the repository.

This repository currently contains the **relay server** and the **page des proches** (family page) from the cahier des charges technique (§1.2, F3, F4, F6).
On this page, relatives can:

- **send messages** to the senior (F4) and see their status (*envoyé → reçu par le boîtier → lu*) live;
- **create reminders** (F3) for medication, appointments or calls, either repeating on chosen days or one-off;
- **adjust the box settings** with the senior's agreement: sleeping hours, inactivity threshold, number of spontaneous conversations per day, voice speed;
- **receive alerts** (F6) live, with a banner on every page, and mark them as handled;
- invite another relative with the box's pairing code, or erase the box's data (right to erasure, GDPR).

The interface is in **French** by default, with an **English** switch in the header; the choice is remembered.
Relatives **never** see the senior's conversations with the box: the relay stores no conversation and no audio.

```
web/      React + Vite + TypeScript (page des proches)
relay/    FastAPI + PostgreSQL (API REST + WebSockets), Alembic migrations
relay/PROTOCOL.md   box ↔ relay protocol, for the Raspberry Pi team
relay/scripts/      create_device.py (provision a box), fake_box.py (simulate the Pi)
```

## Getting started

Requirements: Docker, [uv](https://docs.astral.sh/uv/), Node 20+.

```bash
make install           # Python + JS dependencies, Chromium for the e2e tests
make db                # PostgreSQL in Docker (+ the test databases)
make dev-api           # migrations + API on http://localhost:8000
make dev-web           # page on http://localhost:5173 (other terminal)
make device NAME=Jeanne            # prints the pairing code and the box token
make fake-box TOKEN=<box token>    # simulates the connected box
```

Then create an account on http://localhost:5173, enter the pairing code and send a message.
The fake box acknowledges it as "received", then as "read" one second later.

All-in-one alternative (built page served by FastAPI on :8000): `docker compose --profile full up --build`.

## Tests

```bash
make test-unit   # backend (pytest) + frontend (Vitest + Testing Library + MSW)
make test-int    # backend against real PostgreSQL: API, WebSockets, access rights, migrations
make test-e2e    # Playwright, mobile + desktop: real relay + built page + fake box
make test        # lint + all of the above
```

To use a PostgreSQL other than the Docker one: `make test DB_HOST=localhost:5433`.

## Main technical choices

- **The box opens the connection** (`/ws/box`, outbound WSS) so no port needs opening on the senior's internet box. Messages sent while the box is offline are delivered when it reconnects.
- **Access control**: every route checks that the relative is linked to the box. Another family's box returns 404, so its existence is not revealed. The first relative to link becomes the main contact (*proche référent*) and is the only one who can erase the data.
- **Secrets**: passwords are hashed with bcrypt, sessions use JWT, and only the SHA-256 hash of each box token is stored.
- **Errors** are sent as stable codes (`{"code": "email_taken"}`) that the page translates into French or English.
- **Deployment**: put the relay behind an HTTPS reverse proxy (Let's Encrypt) and set `RELAY_JWT_SECRET` (see `.env.example`). The WebSocket hub lives in memory, so run a single relay process; several processes would need a shared bus such as PostgreSQL `LISTEN/NOTIFY`.
