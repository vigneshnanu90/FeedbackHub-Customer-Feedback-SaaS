# INITIAL.md - FeedbackHub Product Definition

> Build feedback forms, share them by QR code, collect customer reviews, and let AI tell you how customers feel, all in one analytics dashboard.

---

## PRODUCT

### Name
FeedbackHub

### Description
FeedbackHub lets customer success teams create branded feedback forms in minutes, share each form through a public link or a printable QR code, and collect customer reviews without asking customers to sign up. Every response is automatically analyzed by AI (OpenAI) for sentiment (positive / neutral / negative), a sentiment score and key topics. An analytics dashboard turns the responses into trends, sentiment breakdowns, average ratings and NPS so the team can spot unhappy customers early and report on customer satisfaction.

### Target User
Customer success teams: CS managers and support leads who need to collect customer opinions (after onboarding, support tickets, store visits, events) and track satisfaction over time.

### Type
- [x] SaaS (Software as a Service)

---

## TECH STACK

| Layer | Choice |
|-------|--------|
| Backend | FastAPI + Python 3.11+ |
| Frontend | React + Vite + TypeScript |
| Database | PostgreSQL + SQLAlchemy 2.0 + Alembic |
| Auth | JWT (access + refresh) with Email/Password + Google OAuth |
| UI | Mantine (core, form, charts, notifications, dropzone) |
| AI | OpenAI API (sentiment analysis, structured JSON output) |
| QR Codes | `qrcode` (Python) with PNG and SVG output |
| Email | SMTP / Resend (post-MVP notifications) |
| File Storage | Local disk in dev, S3-compatible in prod (post-MVP) |
| Payments | None |

---

## MODULES

### Module 1: Authentication (Required)

**Description:** User accounts, login with email/password or Google, JWT sessions.

**Models:**
```
User:
  - id, email (unique), hashed_password (nullable for OAuth users)
  - full_name, company_name (nullable)
  - is_active, is_verified, is_admin
  - oauth_provider (nullable: "google"), oauth_id (nullable)
  - created_at, updated_at

RefreshToken:
  - id, user_id (FK), token (hashed), expires_at, revoked, created_at
```

**API Endpoints:**
```
POST /api/v1/auth/register        - Create account (email/password)
POST /api/v1/auth/login           - Login, returns access + refresh token
POST /api/v1/auth/refresh         - Rotate refresh token, new access token
POST /api/v1/auth/logout          - Revoke refresh token
GET  /api/v1/auth/me              - Current user profile
PUT  /api/v1/auth/me              - Update profile
GET  /api/v1/auth/google          - Start Google OAuth (redirect, sets state)
GET  /api/v1/auth/google/callback - Google OAuth callback, verifies state
```

**Frontend Pages:**
```
/login     - Login (email/password + "Continue with Google")
/register  - Registration
/profile   - Profile page (protected)
```

---

### Module 2: Forms

**Description:** Form builder where users create feedback forms with different question types.

**Models:**
```
Form:
  - id, user_id (FK)
  - title, description (nullable)
  - slug (unique, URL-safe, used in the public link)
  - thank_you_message
  - logo_url (nullable, post-MVP upload)
  - is_active (closed forms reject new responses)
  - created_at, updated_at

Question:
  - id, form_id (FK, cascade delete)
  - type: enum [rating, nps, short_text, long_text, single_choice, multiple_choice]
  - label, help_text (nullable)
  - is_required
  - options: JSON (choices for single/multiple choice; scale max for rating, default 5)
  - position (int, ordering)
```

**API Endpoints:**
```
GET    /api/v1/forms                  - List my forms (with response counts)
POST   /api/v1/forms                  - Create form (with questions)
GET    /api/v1/forms/{id}             - Get form with questions
PUT    /api/v1/forms/{id}             - Update form + questions (replace set, keep order)
DELETE /api/v1/forms/{id}             - Delete form (and its responses)
POST   /api/v1/forms/{id}/duplicate   - Duplicate a form
PATCH  /api/v1/forms/{id}/status      - Open / close form (is_active)
```

**Frontend Pages:**
```
/forms            - Forms list (cards: title, status, responses, avg sentiment)
/forms/new        - Form builder (add/reorder/remove questions, live preview)
/forms/{id}/edit  - Edit form in builder
/forms/{id}       - Form overview (share panel, recent responses, quick stats)
```

---

### Module 3: Sharing (QR Codes & Links)

**Description:** Every form gets a public link and a QR code that can be downloaded and printed.

**Models:**
- No new tables. Uses `Form.slug`. Response source is tracked in `Response.source`.

**API Endpoints:**
```
GET /api/v1/forms/{id}/share          - Public URL + share info
GET /api/v1/forms/{id}/qr?format=png|svg&size=256..2048
                                      - QR code image (encodes public URL with ?src=qr)
```

**Frontend Pages / Components:**
```
Share panel on /forms/{id}:
  - Copy public link button
  - QR code preview
  - Download PNG / Download SVG buttons
  - "Print poster" view (QR + form title + call to action)
```

---

### Module 4: Responses (Customer Reviews)

**Description:** Public form page for customers (no login), plus a review inbox for the team.

**Models:**
```
Response:
  - id, form_id (FK, cascade delete)
  - respondent_name (nullable), respondent_email (nullable)
  - source: enum [link, qr]
  - ip_hash (for spam/rate limiting, never raw IP), user_agent
  - submitted_at

Answer:
  - id, response_id (FK, cascade delete), question_id (FK)
  - value_text (nullable), value_number (nullable), value_choices: JSON (nullable)
```

**API Endpoints:**
```
# Public (no auth, rate limited)
GET  /api/v1/public/forms/{slug}              - Form definition for respondents
POST /api/v1/public/forms/{slug}/responses    - Submit response (validates required answers, types)

# Authenticated (owner only)
GET    /api/v1/forms/{id}/responses           - List responses (paginated; filters: sentiment, rating, date range, source, search)
GET    /api/v1/responses/{id}                 - Response detail with answers + sentiment
DELETE /api/v1/responses/{id}                 - Delete response
GET    /api/v1/forms/{id}/responses/export    - CSV export (post-MVP)
```

**Frontend Pages:**
```
/f/{slug}                 - Public form page (mobile-first; customers scan the QR and land here)
/f/{slug}/thanks          - Thank-you page
/forms/{id}/responses     - Review inbox (table/cards, sentiment badges, filters)
/responses/{id}           - Response detail (answers, AI sentiment, topics, summary)
```

---

### Module 5: AI Sentiment Analysis

**Description:** Each submitted response is analyzed with the OpenAI API in the background.

**Models:**
```
SentimentAnalysis:
  - id, response_id (FK, unique, cascade delete)
  - status: enum [pending, completed, failed, skipped]
  - label: enum [positive, neutral, negative] (nullable until completed)
  - score: float -1.0..1.0 (nullable)
  - confidence: float 0..1 (nullable)
  - topics: JSON list of short strings (e.g. ["delivery speed", "support"])
  - summary: short one-sentence summary (nullable)
  - model (string), error (nullable)
  - analyzed_at (nullable), created_at
```

**Behavior:**
- On submit, a `pending` SentimentAnalysis row is created and analysis runs via FastAPI `BackgroundTasks` (the public submit request never waits for OpenAI).
- The prompt combines all text answers plus rating/NPS values; OpenAI returns structured JSON (label, score, confidence, topics, summary), validated with Pydantic.
- Responses with no text and no rating are marked `skipped`.
- OpenAI errors and timeouts mark the row `failed` with the error. They can be retried.
- If `OPENAI_API_KEY` is missing, analysis is `skipped` and the app keeps working.

**API Endpoints:**
```
POST /api/v1/responses/{id}/analyze          - Re-run analysis for one response
POST /api/v1/forms/{id}/analyze-pending      - Re-run all pending/failed for a form
```

**Frontend:**
- Sentiment badge (green/gray/red) on every response, topic chips, AI summary on detail page
- "Retry analysis" button on failed responses

---

### Module 6: Analytics Dashboard

**Description:** Overview of feedback across all forms or one form, filterable by date range.

**API Endpoints:**
```
GET /api/v1/analytics/overview?form_id=&from=&to=
    - total responses, avg rating, NPS (promoters - detractors), % positive/neutral/negative
GET /api/v1/analytics/trends?form_id=&from=&to=&interval=day|week
    - responses and avg sentiment score over time
GET /api/v1/analytics/sentiment?form_id=&from=&to=
    - sentiment distribution
GET /api/v1/analytics/topics?form_id=&from=&to=&limit=10
    - top topics with counts and sentiment split
GET /api/v1/analytics/questions/{question_id}
    - per-question breakdown (rating distribution, choice counts)
GET /api/v1/analytics/sources?form_id=
    - responses by source (QR vs link)
```

**Frontend Pages:**
```
/dashboard   - KPI cards (responses, avg rating, NPS, % positive), response trend line chart,
               sentiment donut, top topics bar chart, latest negative feedback list,
               form selector + date range picker (Mantine Charts)
/settings    - User settings
```

---

### Module 7: Email Notifications (Post-MVP)

**Description:** Transactional emails.

- Welcome email on registration
- Forgot/reset password flow (`POST /api/v1/auth/forgot-password`, `POST /api/v1/auth/reset-password`, pages `/forgot-password`, `/reset-password`)
- Alert email to form owner when a **negative** response arrives (toggle per form)
- Optional daily/weekly feedback digest

---

### Module 8: File Uploads (Post-MVP)

**Description:** Images for branding and reviews.

- Form logo upload (shown on public form page and QR poster)
- Optional photo attachment on public responses (max 5 MB, jpg/png/webp, validated by content type)
- `POST /api/v1/uploads` → returns URL; local disk in dev, S3-compatible storage in prod

---

## MVP SCOPE

### Must Have (MVP)
- [x] User registration and login (email/password + Google OAuth)
- [x] Form builder + public form (create forms with all question types; customers submit without login)
- [x] QR code sharing (public link + downloadable PNG/SVG QR code per form)
- [x] AI sentiment on responses (automatic OpenAI analysis: label, score, topics, summary)
- [x] Analytics dashboard (KPIs, trends, sentiment breakdown, top topics, NPS)
- [x] Review inbox with filters

### Nice to Have (Post-MVP)
- [ ] Email notifications (welcome, password reset, negative-feedback alerts, digests)
- [ ] File uploads (form logos, review photos)
- [ ] CSV export of responses
- [ ] Team workspaces (invite CS teammates, roles)
- [ ] Embeddable widget for websites
- [ ] Webhooks / Slack alerts
- [ ] Form templates (CSAT, NPS, post-support survey)

---

## ACCEPTANCE CRITERIA

### Authentication
- [ ] User can register with email/password
- [ ] User can login with email/password
- [ ] User can sign up / login with Google OAuth (state verified)
- [ ] JWT access tokens refresh automatically via refresh token
- [ ] Protected routes redirect to /login

### Forms
- [ ] User can create, edit, duplicate, close and delete forms
- [ ] Builder supports rating, NPS, short text, long text, single choice, multiple choice
- [ ] Questions can be reordered and marked required
- [ ] Users can only see and edit their own forms (403/404 otherwise)

### Sharing
- [ ] Each form has a unique public link `/f/{slug}`
- [ ] QR code downloads as PNG and SVG and scans to the public form
- [ ] Responses arriving via QR are recorded with `source = qr`

### Responses
- [ ] Customers can submit a form on mobile without an account
- [ ] Required questions and answer types are validated server-side
- [ ] Closed forms reject submissions with a clear message
- [ ] Public submit endpoint is rate limited
- [ ] Team can browse, filter (sentiment, rating, date, source) and delete responses

### AI Sentiment
- [ ] Every response with text or a rating gets a sentiment label, score, topics and summary
- [ ] Submission returns immediately; analysis runs in background
- [ ] Failed analyses show as failed and can be retried
- [ ] App works (analysis skipped) when no OpenAI key is configured
- [ ] Tests mock the OpenAI client (no real API calls in CI)

### Analytics
- [ ] Dashboard shows total responses, avg rating, NPS and sentiment %
- [ ] Trend chart, sentiment donut and top topics render with real data
- [ ] Filters by form and date range update all widgets
- [ ] Empty states shown when there is no data yet

### Quality
- [ ] All API endpoints documented in OpenAPI (/docs)
- [ ] Backend test coverage 80%+
- [ ] Frontend TypeScript strict mode passes
- [ ] Docker builds and runs successfully (`docker-compose up`)

---

## SPECIAL REQUIREMENTS

### Security
- [x] Rate limiting on auth endpoints and public submit endpoint
- [x] Input validation on all endpoints (Pydantic)
- [x] SQL injection prevention (SQLAlchemy ORM only)
- [x] XSS prevention (respondent text is rendered as plain text, never HTML)
- [x] CSRF protection via OAuth `state` parameter
- [x] Ownership checks on every form/response/analytics query
- [x] Respondent IPs stored only as salted hashes
- [x] OpenAI API key server-side only; never exposed to the frontend

### Integrations
- [x] OpenAI API for sentiment analysis
- [x] Google OAuth
- [ ] Email service for notifications (post-MVP)
- [ ] File upload storage (post-MVP)
- [ ] Payments (not needed)

---

## AGENTS

> The ORCHESTRATOR coordinates these agents (definitions in `/agents/`):

| Agent | Role | Works On |
|-------|------|----------|
| ORCHESTRATOR | Plans phases, dispatches agents, validates gates | Whole build |
| DATABASE-AGENT | Creates all models and migrations | User, RefreshToken, Form, Question, Response, Answer, SentimentAnalysis |
| BACKEND-AGENT | Builds API endpoints and services | Auth, Forms, Sharing/QR, Responses, Sentiment (OpenAI), Analytics |
| FRONTEND-AGENT | Creates UI pages and components (Mantine) | Builder, public form, inbox, dashboard |
| DEVOPS / TEST / REVIEW | Docker + CI, tests, security review | Run by the ORCHESTRATOR using `skills/DEPLOYMENT.md` and `skills/TESTING.md` |

---

# READY?

```bash
/generate-prp INITIAL.md
```

Then:

```bash
/execute-prp PRPs/feedbackhub-prp.md
```
