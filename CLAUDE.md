# CLAUDE.md - FeedbackHub Project Rules

> Project-specific rules for Claude Code. This file is read automatically.

---

## Project Overview

**Project Name:** FeedbackHub
**Description:** Customer feedback SaaS for customer success teams. Build feedback forms, share them via link/QR code, collect customer reviews, analyze sentiment with AI (OpenAI), and track results in an analytics dashboard.
**Tech Stack:**
- Backend: FastAPI + Python 3.11+
- Frontend: React + Vite + TypeScript (strict)
- Database: PostgreSQL + SQLAlchemy 2.0 + Alembic
- Auth: JWT (access + refresh) with Email/Password + Google OAuth
- UI: Mantine (`@mantine/core`, `@mantine/form`, `@mantine/charts`, `@mantine/notifications`, `@mantine/dates`)
- AI: OpenAI API (sentiment analysis)
- QR: `qrcode` Python library (PNG + SVG)

Product definition lives in `INITIAL.md`.

---

## Project Structure

```
feedbackhub/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py              # pydantic-settings, reads .env
│   │   ├── database.py
│   │   ├── models/
│   │   │   ├── user.py            # User, RefreshToken
│   │   │   ├── form.py            # Form, Question
│   │   │   ├── response.py        # Response, Answer
│   │   │   └── sentiment.py       # SentimentAnalysis
│   │   ├── schemas/               # Pydantic request/response models per module
│   │   ├── routers/
│   │   │   ├── auth.py
│   │   │   ├── forms.py
│   │   │   ├── sharing.py         # share info + QR endpoint
│   │   │   ├── public.py          # public form fetch + submit (no auth)
│   │   │   ├── responses.py
│   │   │   ├── sentiment.py
│   │   │   └── analytics.py
│   │   ├── services/
│   │   │   ├── form_service.py
│   │   │   ├── qr_service.py
│   │   │   ├── response_service.py
│   │   │   ├── sentiment_service.py   # OpenAI client wrapper (mockable)
│   │   │   └── analytics_service.py
│   │   └── auth/                  # JWT, password hashing, Google OAuth, dependencies
│   ├── alembic/
│   ├── tests/
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/            # forms/, responses/, analytics/, sharing/, layout/
│   │   ├── pages/                 # Login, Register, Dashboard, Forms, FormBuilder, PublicForm, ...
│   │   ├── hooks/
│   │   ├── services/              # API client (axios) + per-module API functions
│   │   ├── context/               # AuthContext
│   │   └── types/
│   └── package.json
├── docker-compose.yml
├── .claude/commands/
├── skills/
├── agents/
└── PRPs/
```

---

## Code Standards

### Python (Backend)
```python
# ALWAYS use type hints
def get_form(db: Session, form_id: int, owner_id: int) -> Form:
    pass

# ALWAYS add docstrings for public functions
def create_form(db: Session, owner_id: int, data: FormCreate) -> Form:
    """
    Create a new feedback form with its questions.

    Args:
        db: Database session
        owner_id: ID of the user who owns the form
        data: Form creation data (title, description, questions)

    Returns:
        Created Form object
    """
    pass
```

- Routers stay thin; business logic goes in `services/`.
- Use Pydantic v2 schemas for every request and response body.

### TypeScript (Frontend)
```typescript
// ALWAYS define interfaces for props and data
type QuestionType = 'rating' | 'nps' | 'short_text' | 'long_text' | 'single_choice' | 'multiple_choice';
type SentimentLabel = 'positive' | 'neutral' | 'negative';

interface Question {
  id: number;
  type: QuestionType;
  label: string;
  isRequired: boolean;
  options: string[] | null;
  position: number;
}

interface FeedbackForm {
  id: number;
  title: string;
  description: string | null;
  slug: string;
  isActive: boolean;
  questions: Question[];
}

// NO any types allowed
const fetchForm = async (id: number): Promise<FeedbackForm> => {
  // ...
};
```

---

## Forbidden Patterns

### Backend
- ❌ Never use `print()`. Use the `logging` module
- ❌ Never store passwords in plain text. Use bcrypt
- ❌ Never hardcode secrets (OpenAI key, JWT secret, OAuth secrets). Use environment variables
- ❌ Never use `SELECT *` or raw SQL string building. Use the SQLAlchemy ORM with explicit columns where needed
- ❌ Never skip input validation
- ❌ Never call OpenAI inside the request/response cycle of the public submit endpoint. Use background tasks
- ❌ Never make real OpenAI calls in tests. Mock `sentiment_service`
- ❌ Never store raw respondent IP addresses. Store a salted hash only

### Frontend
- ❌ Never use `any` type
- ❌ Never leave console.log in production
- ❌ Never skip error handling in async operations (show Mantine notifications)
- ❌ Never use inline styles. Use Mantine props, `style` props from the theme, or CSS modules
- ❌ Never render respondent text with `dangerouslySetInnerHTML`
- ❌ Never expose the OpenAI key or call OpenAI from the browser

---

## Module-Specific Rules

### Forms Module
- Every form belongs to a user (`user_id` FK); all queries filter by the current user
- `slug` is unique, URL-safe and random (not the sequential id) so forms can't be enumerated
- Question `type` must be one of: `rating`, `nps`, `short_text`, `long_text`, `single_choice`, `multiple_choice`
- Rating scale is 1..N (default 5); NPS is always 0..10
- Choice questions must have at least 2 options
- Deleting a form cascades to its questions, responses, answers and sentiment rows

### Sharing Module
- Public URL format: `{FRONTEND_URL}/f/{slug}`; the QR code encodes `{FRONTEND_URL}/f/{slug}?src=qr`
- QR endpoint supports `format=png|svg` and `size` between 256 and 2048 px
- Only the form owner can fetch share info / QR images

### Responses Module
- Public endpoints live under `/api/v1/public/` and require no auth
- Public submit is rate limited per IP hash (e.g. 10/minute) and rejected if the form is closed
- Server validates required questions and value types per question type
- `source` is `qr` when submitted with `?src=qr`, otherwise `link`

### AI Sentiment Module
- Every response gets exactly one SentimentAnalysis row (`pending` → `completed` | `failed` | `skipped`)
- Label must be one of: `positive`, `neutral`, `negative`; score in -1.0..1.0
- Use OpenAI structured / JSON output, validated with a Pydantic model before saving
- Model name comes from `OPENAI_MODEL`; set a request timeout and handle errors by marking `failed`
- If `OPENAI_API_KEY` is empty, mark analyses `skipped`. The app must keep working

### Analytics Module
- All analytics are scoped to the current user's forms
- NPS = % promoters (9–10) − % detractors (0–6), computed from NPS questions only
- Do aggregation in SQL (GROUP BY / date_trunc), not by loading all rows into Python
- Return empty-but-valid payloads when there is no data

---

## API Conventions

- All endpoints prefixed with `/api/v1/`
- Use plural nouns for resources: `/forms`, `/responses`
- Public (unauthenticated) routes under `/api/v1/public/`
- List endpoints are paginated (`page`, `page_size`, max 100)
- Return appropriate HTTP status codes:
  - 200: Success
  - 201: Created
  - 204: Deleted
  - 400: Bad Request
  - 401: Unauthorized
  - 403: Forbidden
  - 404: Not Found (also used for other users' resources)
  - 409: Conflict
  - 410: Gone (form closed)
  - 422: Validation error
  - 429: Rate limited

---

## Authentication

### JWT Configuration
- Access token expires: 30 minutes
- Refresh token expires: 7 days (stored hashed, rotated on use)
- Algorithm: HS256

### OAuth Providers
- Google OAuth 2.0 enabled
- Always verify the `state` parameter for CSRF protection
- Link Google accounts to existing users by verified email

---

## Environment Variables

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

# OpenAI (sentiment analysis)
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini   # any JSON-capable chat model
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

## Development Commands

```bash
# Backend
cd backend
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload

# Frontend
cd frontend
npm install
npm run dev

# Docker
docker-compose up -d

# Tests
pytest backend/tests -v --cov=app
cd frontend && npm test

# Linting / type checks
ruff check backend/
cd frontend && npm run lint && npm run type-check
```

---

## Commit Message Format

```
feat(forms): add question reordering
fix(responses): validate required answers
refactor(sentiment): extract OpenAI client
test(analytics): add NPS calculation tests
docs: update README
```

Modules: `auth`, `forms`, `sharing`, `responses`, `sentiment`, `analytics`, `notifications`, `uploads`, `infra`.

---

## Skills Reference

| Task | Skill to Read |
|------|---------------|
| Database models | skills/DATABASE.md |
| API + Auth | skills/BACKEND.md |
| React + UI | skills/FRONTEND.md (use Mantine instead of the Chakra/Tailwind examples) |
| Testing | skills/TESTING.md |
| Deployment | skills/DEPLOYMENT.md |

---

## Agent Coordination

For complex tasks, the ORCHESTRATOR (`agents/ORCHESTRATOR.md`) coordinates:
- DATABASE-AGENT → Models + migrations
- BACKEND-AGENT → API, auth, OpenAI sentiment, QR, analytics
- FRONTEND-AGENT → Mantine UI, builder, public form, dashboard
- Testing, review and Docker/CI are run by the ORCHESTRATOR using the skills files

Read agent definitions in `/agents/`.

---

## Workflow

```
1. INITIAL.md defines the product (done)
2. /generate-prp INITIAL.md
3. /execute-prp PRPs/feedbackhub-prp.md
```
