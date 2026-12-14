# FeedbackHub

> Build feedback forms, share them by QR code, collect customer reviews, and let AI tell you how customers feel — all in one analytics dashboard.

FeedbackHub is a customer-feedback SaaS for **customer success teams**:

- **Form builder:** rating, NPS, short/long text, single and multiple choice questions, drag-and-drop ordering, live preview
- **Sharing:** a public link per form plus a downloadable **QR code** (PNG/SVG) and a printable poster
- **Customer reviews:** a mobile-first public form, no sign-up for customers
- **AI sentiment:** every response is analysed with OpenAI in the background (positive / neutral / negative, score, topics, one-line summary)
- **Analytics dashboard:** responses, average rating, NPS, sentiment breakdown, trends, top topics, QR vs. link
- **Review inbox:** filter by sentiment, rating, date, source and text search

## Tech stack

| Layer | Technology |
|-------|------------|
| Backend | FastAPI, Python 3.12, SQLAlchemy 2, Alembic, Pydantic v2 |
| Database | PostgreSQL 16 (Docker) or SQLite (local dev and tests) |
| Auth | JWT access + rotating refresh tokens, email/password (bcrypt) and Google OAuth |
| AI | OpenAI Chat Completions (JSON mode) |
| Frontend | React 19, TypeScript (strict), Vite, Mantine 9, TanStack Query, React Router |
| Infra | Docker, docker-compose, nginx, GitHub Actions CI |

## Run locally (no Docker)

You need Python 3.12 and Node 22+. The app uses SQLite by default, so no database server is required.

```bash
# Backend (http://localhost:8000, API docs at /docs)
cd backend
python -m venv .venv
.venv/Scripts/activate          # Windows; on macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env            # optional: add OPENAI_API_KEY / Google credentials
alembic upgrade head
python -m scripts.seed          # demo data: demo@feedbackhub.app / Demo1234!
uvicorn app.main:app --reload

# Frontend (http://localhost:5173), in a second terminal
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 and sign in with **demo@feedbackhub.app / Demo1234!** to see a populated dashboard, or register a new account.

## Run with Docker

The Docker stack runs the backend with `ENVIRONMENT=production`. In production the backend **refuses to start** while `SECRET_KEY` is a placeholder (or shorter than 32 characters) or `IP_HASH_SALT` is a placeholder, so generate real values first:

```bash
cp .env.example .env            # also where OpenAI / Google keys go
# Replace the placeholder secrets with random values:
python -c "import secrets; print('SECRET_KEY=' + secrets.token_urlsafe(48))" >> .env
python -c "import secrets; print('IP_HASH_SALT=' + secrets.token_urlsafe(32))" >> .env
# (delete the original SECRET_KEY / IP_HASH_SALT placeholder lines from .env, or edit them in place)
docker compose up -d --build
docker compose exec backend python -m scripts.seed   # optional demo data
```

| Service | URL |
|---------|-----|
| Frontend | http://localhost:3000 |
| Backend API | http://localhost:8000 |
| API docs | disabled in production (`/docs` is available when `ENVIRONMENT` is not `production`) |

Behind a reverse proxy or load balancer, set `FORWARDED_ALLOW_IPS` to the proxy's IP(s) so uvicorn trusts its `X-Forwarded-For` header. Rate limits and respondent IP hashes use that client IP; a raw `X-Forwarded-For` header from anyone else is ignored. The frontend's Content-Security-Policy allows API calls only to `API_ORIGIN` (set in `docker-compose.yml`), which must match the origin of `VITE_API_URL`.

There is also a hot-reload dev stack, `docker compose -f docker-compose.dev.yml up`, with the frontend on port 5173.

## Deploy to the Hostinger VPS

Live at **https://feedbackhub.vickycore.io**. The VPS runs the same compose stack with `docker-compose.vps.yml`, which binds the containers to `127.0.0.1:8091` (frontend) and `127.0.0.1:8092` (API). The host nginx (`deploy/hostinger/nginx-feedbackhub.conf`) serves both from one HTTPS origin, with a Let's Encrypt certificate from certbot.

```bash
bash deploy/hostinger/deploy.sh      # upload code + rebuild (never uploads your local .env)
```

- **Server secrets:** `/opt/apps/feedbackhub/.env` (mode 600) has its own `SECRET_KEY`, `IP_HASH_SALT` and the Google credentials. Edit it there, then run `docker compose -f docker-compose.yml -f docker-compose.vps.yml up -d backend`.
- **Google OAuth:** add the origin `https://feedbackhub.vickycore.io` and the redirect URI `https://feedbackhub.vickycore.io/api/v1/auth/google/callback` to the OAuth client.
- **Logs:** `ssh root@189.72.156.13 'cd /opt/apps/feedbackhub && docker compose -f docker-compose.yml -f docker-compose.vps.yml logs -f backend'`

## Configuration

Copy `.env.example` (root, for Docker) or `backend/.env.example` (for the backend run from `backend/`) to `.env`. Key settings:

| Variable | Purpose |
|----------|---------|
| `SECRET_KEY` | JWT signing key. Required in production: at least 32 random characters (placeholders are rejected at startup) |
| `DATABASE_URL` | Defaults to SQLite; docker-compose sets PostgreSQL |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | AI sentiment. When the key is empty, analysis is skipped and the app keeps working |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Google sign-in. When empty, the Google button reports that it isn't configured |
| `FRONTEND_URL` | Base URL used in public form links and QR codes |
| `IP_HASH_SALT` | Salt for hashing respondent IPs (raw IPs are never stored). Must be changed in production |
| `RATE_LIMIT_PUBLIC_SUBMIT`, `RATE_LIMIT_ANALYZE` | Per-IP limits for public submissions (default `60/minute`, generous for shared venue Wi-Fi) and manual re-analysis (default `10/minute`) |
| `FORWARDED_ALLOW_IPS` | Proxy IPs trusted for `X-Forwarded-*` headers (default `127.0.0.1`) |
| `VITE_API_URL` | Backend URL for the frontend (read at build time) |

**Google OAuth setup:** in Google Cloud Console, create an OAuth client of type "Web application" and add `http://localhost:8000/api/v1/auth/google/callback` as an authorized redirect URI.

### Security and reliability behaviour

- **Refresh tokens** rotate atomically. Presenting a refresh token that was already used or revoked counts as theft: every refresh token of that account is revoked, so the user has to sign in again.
- **Google sign-in** links to an existing account with the same email. If that account never verified its email, its password is removed and its sessions are revoked before linking, so a pre-registered password can't take over the Google account.
- **Sentiment errors** stored on failed analyses are generic: `AI service timeout`, `AI service error` or `Invalid AI response`. Full details go to the server log only.
- **`POST /forms/{id}/analyze-pending`** re-queues `failed` analyses, `pending` analyses queued more than 5 minutes ago, and responses with no analysis. It handles at most 100 per call and returns `queued`; call it again for the rest. Both re-analysis endpoints are rate limited (`RATE_LIMIT_ANALYZE`).
- **Response and analytics filters**: `date_from` after `date_to`, or `min_rating` above `max_rating`, return 400. Analytics date ranges are capped at about 3 years (`MAX_TREND_DAYS`); a longer range returns 400.
- **The frontend inbox** stops polling for sentiment after about 30 refreshes, or once a pending analysis is more than 5 minutes old. The response detail view shows **Retry analysis** when an analysis has been pending for more than 2 minutes.

## Tests and checks

```bash
cd backend
pytest --cov=app                # backend tests + coverage
ruff check . && mypy app

cd ../frontend
npm test && npm run lint && npm run type-check && npm run build
```

CI (`.github/workflows/ci.yml`) runs all of these and also runs the migration against PostgreSQL 16.

## Project layout

```
backend/    FastAPI app (routers, services, schemas, models), Alembic migrations, seed script, tests
frontend/   React + Mantine app (pages, components, hooks, services, types)
PRPs/       Build blueprint (feedbackhub-prp.md) and API/model contract (feedbackhub-contract.md)
agents/     Agent definitions used to build the project
skills/     Coding patterns referenced by the agents
INITIAL.md  Product definition
CLAUDE.md   Project rules for Claude Code
```

## Roadmap (post-MVP)

Email notifications (welcome, password reset, negative-feedback alerts), file uploads (form logos, review photos), CSV export, team workspaces, an embeddable widget, webhooks and form templates.
