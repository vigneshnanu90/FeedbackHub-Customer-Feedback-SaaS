# PRP: FeedbackHub

> Implementation blueprint for parallel agent execution

---

## METADATA

| Field | Value |
|-------|-------|
| **Product** | FeedbackHub |
| **Type** | SaaS |
| **Version** | 1.0 |
| **Created** | 2026-12-12 |
| **Complexity** | Medium-High (AI sentiment + QR codes + analytics) |
| **Source** | `INITIAL.md` (product), `CLAUDE.md` (rules) |

---

## PRODUCT OVERVIEW

**Description:** FeedbackHub lets customer success teams build feedback forms, share them through a public link or printable QR code, and collect customer reviews without asking customers to sign up. Every response is analyzed by OpenAI for sentiment (label, score, topics, summary), and an analytics dashboard shows trends, sentiment breakdown, average rating and NPS.

**Value Proposition:** CS teams spot unhappy customers early and report on satisfaction without reading every review by hand. They can put a QR code on a receipt, table or support email and get AI-scored feedback in a live dashboard within minutes.

**MVP Scope:**
- [ ] User registration and login (email/password + Google OAuth)
- [ ] Form builder + public form (all question types; customers submit without login)
- [ ] QR code sharing (public link + PNG/SVG QR download per form)
- [ ] AI sentiment on every response (label, score, topics, summary)
- [ ] Analytics dashboard (KPIs, trends, sentiment, topics, NPS)
- [ ] Review inbox with filters

**Post-MVP (do NOT build in this PRP):** email notifications + forgot password, file uploads, CSV export, team workspaces, embeddable widget, webhooks, form templates.

---

## TECH STACK

| Layer | Technology | Skill Reference |
|-------|------------|-----------------|
| Backend | FastAPI + Python 3.11+, Pydantic v2, pydantic-settings | skills/BACKEND.md |
| Frontend | React 18 + TypeScript (strict) + Vite, React Router, TanStack Query, axios | skills/FRONTEND.md |
| UI | Mantine 7 (`core`, `hooks`, `form`, `charts`, `dates`, `notifications`), `@tabler/icons-react`, `@dnd-kit` for question reordering | skills/FRONTEND.md (adapt its Chakra/Tailwind examples to Mantine) |
| Database | PostgreSQL 16 + SQLAlchemy 2.0 + Alembic | skills/DATABASE.md |
| Auth | JWT (python-jose) + bcrypt (passlib) + Google OAuth (authlib/httpx) | skills/BACKEND.md (JWT Auth, Auth Dependencies, Google OAuth) |
| AI | `openai` Python SDK, JSON structured output | — |
| QR | `qrcode[pil]` (PNG) + `qrcode.image.svg` (SVG) | — |
| Rate limiting | `slowapi` | — |
| Testing | pytest + pytest-cov + httpx TestClient; Vitest + React Testing Library | skills/TESTING.md |
| Deployment | Docker + docker-compose + nginx + GitHub Actions | skills/DEPLOYMENT.md |

---

## DATABASE MODELS

All models use the base mixins (`id`, `created_at`, `updated_at`) from `skills/DATABASE.md`.

### User
- id, email (unique, indexed), hashed_password (nullable for OAuth), full_name, company_name (nullable)
- is_active (default true), is_verified, is_admin
- oauth_provider (nullable, "google"), oauth_id (nullable)
- relationships: forms (1-N), refresh_tokens (1-N)

### RefreshToken
- id, user_id (FK users, cascade), token_hash (unique), expires_at, revoked (default false)

### Form
- id, user_id (FK users, cascade, indexed)
- title, description (nullable), slug (unique, random URL-safe ~10 chars)
- thank_you_message (default "Thanks for your feedback!"), logo_url (nullable, post-MVP)
- is_active (default true)
- relationships: questions (1-N, ordered by position, cascade), responses (1-N, cascade)

### Question
- id, form_id (FK forms, cascade, indexed)
- type: enum `question_type` [rating, nps, short_text, long_text, single_choice, multiple_choice]
- label, help_text (nullable), is_required (default false)
- options: JSONB (choices list, or `{ "max": 5 }` for rating)
- position (int)

### Response
- id, form_id (FK forms, cascade)
- respondent_name (nullable), respondent_email (nullable)
- source: enum `response_source` [link, qr]
- ip_hash, user_agent (nullable)
- submitted_at (default now)
- index: (form_id, submitted_at)
- relationships: answers (1-N, cascade), sentiment (1-1, cascade)

### Answer
- id, response_id (FK responses, cascade, indexed), question_id (FK questions, cascade)
- value_text (nullable), value_number (nullable int), value_choices (JSONB, nullable)

### SentimentAnalysis
- id, response_id (FK responses, cascade, **unique**)
- status: enum `analysis_status` [pending, completed, failed, skipped]
- label: enum `sentiment_label` [positive, neutral, negative] (nullable, indexed)
- score (float -1..1, nullable), confidence (float 0..1, nullable)
- topics (JSONB list of strings, default []), summary (nullable)
- model (string), error (nullable), analyzed_at (nullable)

**Migration:** one initial Alembic revision creating all 7 tables + 4 enums.

---

## MODULES

### Module 1: Authentication
**Agents:** DATABASE-AGENT + BACKEND-AGENT + FRONTEND-AGENT

**Backend Endpoints:**
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /api/v1/auth/register | Create account (email/password), returns tokens |
| POST | /api/v1/auth/login | Login, returns access + refresh token (rate limited 5/min) |
| POST | /api/v1/auth/refresh | Rotate refresh token, new access token |
| POST | /api/v1/auth/logout | Revoke refresh token |
| GET | /api/v1/auth/me | Current user |
| PUT | /api/v1/auth/me | Update full_name / company_name |
| GET | /api/v1/auth/google | Redirect to Google, sets signed `state` |
| GET | /api/v1/auth/google/callback | Verify state, upsert user by verified email, redirect to frontend with tokens |

**Frontend Pages:**
| Route | Page | Components |
|-------|------|------------|
| /login | LoginPage | LoginForm (`@mantine/form`), GoogleButton |
| /register | RegisterPage | RegisterForm, GoogleButton |
| /auth/callback | OAuthCallbackPage | Reads tokens, stores, redirects to /dashboard |
| /profile | ProfilePage | ProfileForm |

**Shared:** `AuthContext`, `ProtectedRoute`, axios interceptor that refreshes the access token on 401 (pattern in skills/FRONTEND.md "API Client" + "Auth Context").

---

### Module 2: Forms
**Agents:** BACKEND-AGENT + FRONTEND-AGENT

**Backend Endpoints:**
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /api/v1/forms | List my forms with response_count, avg_sentiment_score (paginated) |
| POST | /api/v1/forms | Create form with questions (generates slug) |
| GET | /api/v1/forms/{id} | Form with ordered questions |
| PUT | /api/v1/forms/{id} | Update form + replace question set |
| DELETE | /api/v1/forms/{id} | Delete form (cascade) → 204 |
| POST | /api/v1/forms/{id}/duplicate | Copy form + questions, new slug, title "(copy)" |
| PATCH | /api/v1/forms/{id}/status | `{ is_active }` open/close |

**Validation:** choice questions need ≥2 options; rating max 3–10; NPS fixed 0–10; ≥1 question per form; ownership → 404 for other users.

**Frontend Pages:**
| Route | Page | Components |
|-------|------|------------|
| /forms | FormsListPage | FormCard (title, status badge, responses, sentiment), EmptyState |
| /forms/new | FormBuilderPage | QuestionList (dnd-kit), QuestionEditor per type, AddQuestionMenu, FormPreview (live) |
| /forms/:id/edit | FormBuilderPage (edit mode) | same as above |
| /forms/:id | FormOverviewPage | SharePanel, QuickStats, RecentResponses, open/close toggle |

---

### Module 3: Sharing (QR Codes & Links)
**Agents:** BACKEND-AGENT + FRONTEND-AGENT

**Backend Endpoints:**
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /api/v1/forms/{id}/share | `{ public_url, qr_url, slug }` |
| GET | /api/v1/forms/{id}/qr?format=png\|svg&size=512 | QR image of `{FRONTEND_URL}/f/{slug}?src=qr`; size 256–2048; `Content-Disposition` for download |

**Service:** `qr_service.generate(url, fmt, size) -> bytes`.

**Frontend Components:**
| Location | Component | Notes |
|----------|-----------|-------|
| /forms/:id | SharePanel | CopyButton for link, QR preview (fetched as blob with auth), Download PNG/SVG |
| /forms/:id/poster | QrPosterPage | Printable: form title, QR, "Scan to share your feedback", `window.print()` |

---

### Module 4: Responses (Customer Reviews)
**Agents:** BACKEND-AGENT + FRONTEND-AGENT

**Backend Endpoints:**
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /api/v1/public/forms/{slug} | Public form definition (no owner data); 410 if closed |
| POST | /api/v1/public/forms/{slug}/responses?src=qr | Submit; validates required + types; creates Response, Answers, pending SentimentAnalysis; schedules background analysis; rate limited 10/min per IP; 201 |
| GET | /api/v1/forms/{id}/responses | Paginated; filters `sentiment`, `min_rating`, `max_rating`, `from`, `to`, `source`, `q` (text search) |
| GET | /api/v1/responses/{id} | Detail: answers joined with question labels + sentiment |
| DELETE | /api/v1/responses/{id} | 204 |

**Frontend Pages:**
| Route | Page | Components |
|-------|------|------------|
| /f/:slug | PublicFormPage | Mobile-first, no AppShell; RatingInput (Mantine `Rating`), NpsInput (0–10 SegmentedControl), TextInput/Textarea, Radio/Checkbox groups; form logo/title |
| /f/:slug/thanks | ThankYouPage | Form's thank-you message |
| /forms/:id/responses | ResponsesInboxPage | Filter bar (sentiment, rating, date range, source, search), ResponseCard/Table, SentimentBadge, pagination |
| /responses/:id | ResponseDetailPage | Answers list, SentimentPanel (label, score bar, topics chips, summary), Retry button, Delete |

Respondent text is always rendered as plain text (no `dangerouslySetInnerHTML`).

---

### Module 5: AI Sentiment Analysis
**Agents:** BACKEND-AGENT (+ FRONTEND-AGENT for badges/panel)

**Flow:**
1. Public submit creates `SentimentAnalysis(status=pending)` and adds `BackgroundTasks.add_task(analyze_response, response_id)`.
2. `sentiment_service.analyze_response` opens its own DB session, builds a prompt from all text answers + rating/NPS values (question labels included), calls OpenAI with `response_format` JSON schema and `OPENAI_TIMEOUT_SECONDS`.
3. Output validated by Pydantic `SentimentResult { label: Literal[...], score: confloat(-1,1), confidence: confloat(0,1), topics: list[str] (≤5, lowercase, ≤4 words), summary: str (≤200 chars) }`.
4. Success → `completed`; exception/invalid JSON → `failed` + error; no text and no rating → `skipped`; empty `OPENAI_API_KEY` → `skipped`.
5. The OpenAI client sits behind an interface (`SentimentAnalyzer` protocol) so tests inject a fake.

**Backend Endpoints:**
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /api/v1/responses/{id}/analyze | Re-run analysis for one response (owner only), 202 |
| POST | /api/v1/forms/{id}/analyze-pending | Re-run all pending/failed for a form, returns count, 202 |

**Frontend Components:** SentimentBadge (green/gray/red + "Analyzing…" for pending), TopicChips, SentimentPanel, RetryAnalysisButton. Inbox polls (React Query `refetchInterval`) while any visible row is pending.

---

### Module 6: Analytics Dashboard
**Agents:** BACKEND-AGENT + FRONTEND-AGENT

All queries are scoped to the current user's forms and use SQL aggregation (`func.count`, `func.avg`, `date_trunc`). Common query params: `form_id` (optional), `from`, `to` (default last 30 days).

**Backend Endpoints:**
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /api/v1/analytics/overview | total_responses, avg_rating (normalized to 5), nps (null if no NPS answers), positive/neutral/negative % |
| GET | /api/v1/analytics/trends?interval=day\|week | `[{ date, responses, avg_score }]` |
| GET | /api/v1/analytics/sentiment | `{ positive, neutral, negative, pending, failed }` counts |
| GET | /api/v1/analytics/topics?limit=10 | `[{ topic, count, positive, neutral, negative }]` (unnest JSONB topics) |
| GET | /api/v1/analytics/questions/{question_id} | Rating/NPS distribution or choice counts |
| GET | /api/v1/analytics/sources | `{ link, qr }` counts |

**Frontend Pages:**
| Route | Page | Components |
|-------|------|------------|
| /dashboard | DashboardPage | FormSelect + DatePickerInput range; KpiCards (responses, avg rating, NPS, % positive); TrendChart (`LineChart`); SentimentDonut (`DonutChart`); TopTopicsChart (`BarChart`); SourceSplit; LatestNegativeFeedback list; EmptyState with "Create your first form" CTA |
| /settings | SettingsPage | Profile + preferences |

---

### App Shell
Mantine `AppShell` with navbar: Dashboard, Forms, Settings, user menu (Profile, Logout). Public routes `/f/*` render without the shell.

**Total MVP:** 6 modules · 7 models · 30 endpoints (+ `/health`) · 15 routes

---

## PHASE EXECUTION PLAN

> Only ORCHESTRATOR, DATABASE-AGENT, BACKEND-AGENT and FRONTEND-AGENT definitions exist in `/agents/`. DEVOPS, TEST and REVIEW work is done by the ORCHESTRATOR using `skills/DEPLOYMENT.md` and `skills/TESTING.md`.

**Phase 1: Foundation (parallel)**
- DATABASE-AGENT: `database.py`, `models/` (all 7 models + enums), Alembic init + initial migration
- BACKEND-AGENT: `main.py` (CORS for FRONTEND_URL, routers mounted under `/api/v1`, `/health`), `config.py`, `exceptions.py`, slowapi limiter, `requirements.txt`, empty router/service skeletons
- FRONTEND-AGENT: Vite + TS strict, Mantine provider + theme + Notifications, React Router, TanStack Query client, axios API client with refresh interceptor, AuthContext, ProtectedRoute, AppShell layout, shared `types/`
- DEVOPS (Orchestrator): `backend/Dockerfile`, `frontend/Dockerfile` + `nginx.conf`, `docker-compose.yml` (postgres, backend, frontend), `.env.example`, `.gitignore`, `.github/workflows/ci.yml`

**Validation Gate 1**

**Phase 2: Modules (backend + frontend paired per module, in dependency order)**
1. Auth: JWT + Google OAuth endpoints ↔ Login/Register/OAuth callback/Profile pages
2. Forms: CRUD + duplicate + status ↔ Forms list, Builder, Overview
3. Sharing: share + QR endpoints ↔ SharePanel, poster page
4. Responses: public fetch/submit + inbox endpoints ↔ PublicForm, Thanks, Inbox, Detail
5. Sentiment: OpenAI service, background task, retry endpoints ↔ badges, panel, polling
6. Analytics: 6 aggregation endpoints ↔ Dashboard with Mantine Charts

Backend for module N+1 can start while frontend for module N is in progress.

**Validation Gate 2**

**Phase 3: Quality (parallel)**
- TEST: pytest for every router + services (auth, ownership 404s, slug uniqueness, required-answer validation, closed form 410, rate limit 429, QR PNG/SVG content types, sentiment success/failed/skipped with fake analyzer, NPS math, analytics on seeded data); Vitest/RTL for LoginForm, FormBuilder, PublicForm, SentimentBadge, Dashboard empty state
- REVIEW: security checklist (ownership on every query, no raw IPs, OpenAI key server-only, XSS-safe rendering, OAuth state, secrets in env), performance (no N+1, `selectinload`, analytics aggregated in SQL)
- Seed script `backend/scripts/seed.py`: demo user, 2 forms, ~50 responses with sentiment for a populated dashboard demo

**Final Validation**

---

## VALIDATION GATES

| Gate | Commands |
|------|----------|
| 1 | `pip install -r backend/requirements.txt`, `alembic upgrade head`, `cd frontend && npm install`, `docker-compose config` |
| 2 | `ruff check backend/`, `cd frontend && npm run lint && npm run type-check` |
| 3 | `pytest backend/tests --cov=app --cov-fail-under=80`, `cd frontend && npm test` |
| Final | `docker-compose up -d --build`, `curl localhost:8000/health`, `curl localhost:8000/docs` |

**Manual smoke test (Final):** register → create form with rating + NPS + text questions → download QR → open `/f/{slug}?src=qr` on mobile view → submit → response appears in inbox with source "qr" → sentiment changes from "Analyzing…" to a label → dashboard KPIs, trend, donut and topics update.

---

## ENVIRONMENT VARIABLES

```env
# Database
DATABASE_URL=postgresql://user:password@localhost:5432/feedbackhub

# Auth
SECRET_KEY=your-secret-key-change-in-production
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=30
REFRESH_TOKEN_EXPIRE_DAYS=7

# Google OAuth
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
GOOGLE_REDIRECT_URI=http://localhost:8000/api/v1/auth/google/callback

# OpenAI (sentiment analysis) — leave key empty to skip analysis
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
OPENAI_TIMEOUT_SECONDS=20

# Public links / QR codes
FRONTEND_URL=http://localhost:5173
IP_HASH_SALT=change-me

# Email (post-MVP)
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
EMAIL_FROM=noreply@feedbackhub.app

# Uploads (post-MVP)
UPLOAD_DIR=./uploads
MAX_UPLOAD_MB=5

# Frontend
VITE_API_URL=http://localhost:8000
```

---

## NEXT STEP

Execute with parallel agents:

```bash
/execute-prp PRPs/feedbackhub-prp.md
```
