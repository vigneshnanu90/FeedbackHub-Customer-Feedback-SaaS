# FeedbackHub — Build Contract (source of truth for all agents)

> Every agent MUST follow this file exactly. It refines `PRPs/feedbackhub-prp.md`.
> Where this file and the PRP disagree, **this file wins**.
> Do not edit files owned by another agent (see "File ownership").

---

## 0. Environment facts (this machine)

- OS: Windows 11. Use forward slashes in code. Shell: PowerShell or Git Bash.
- Python: **use only** `backend/.venv/Scripts/python.exe` (Python 3.12, deps from `backend/requirements-dev.txt` already installed). Never install packages globally. If you truly need a new backend dependency, add it to `backend/requirements.txt` AND install it into the venv, and report it.
- Run backend commands from the `backend/` directory, e.g. `cd backend; .venv/Scripts/python.exe -m pytest`.
- Node 24 / npm 11 are installed. Frontend lives in `frontend/`.
- **No PostgreSQL and no running Docker on this machine.** Local dev and tests use SQLite (`DATABASE_URL` default `sqlite:///./feedbackhub.db` in `backend/app/config.py`). Production/docker-compose uses PostgreSQL 16. Therefore all SQL **must be portable between SQLite and PostgreSQL**:
  - JSON columns: use `JSONType` from `app/models/base.py` (= `JSON().with_variant(JSONB(), "postgresql")`).
  - Enums: `sqlalchemy.Enum(PyEnum, native_enum=False, length=20, values_callable=lambda e: [m.value for m in e])`.
  - No `date_trunc`, no `unnest`, no `ILIKE` raw SQL. Day bucketing: `func.date(Response.submitted_at)` (returns `str` on SQLite, `date` on Postgres — normalize to `YYYY-MM-DD` string). Week bucketing: aggregate by day in SQL, roll up to ISO weeks (Monday start) in Python. Case-insensitive search: `func.lower(col).contains(q.lower())`.
  - Topic counting: select only `(SentimentAnalysis.topics, SentimentAnalysis.label)` for the filtered rows and count in Python (documented MVP trade-off).
- `backend/app/config.py` already exists (owned by the orchestrator). Import `from app.config import settings`. Read it for setting names; do not rename settings.

---

## 1. Conventions

- API prefix `/api/v1`. JSON is **snake_case** everywhere; frontend TypeScript types mirror the snake_case field names exactly (no camelCase mapping layer).
- Datetimes: ISO 8601 strings with timezone (UTC). Dates (query params / chart points): `YYYY-MM-DD`.
- Pagination: query `page` (≥1, default 1), `page_size` (1–100, default 20). Response `Paginated[T] = { items: T[], total: int, page: int, page_size: int }`.
- Errors: `{ "detail": string }` (FastAPI default) — custom `AppException` handler returns `{ "detail": message, "code": CODE }` with its status. 422 validation errors keep FastAPI's default shape.
- Other users' resources → **404** (never 403) so IDs can't be probed.
- Auth: `Authorization: Bearer <access_token>`, scheme via `fastapi.security.HTTPBearer` (auto_error=False → raise 401 ourselves).
- Python: SQLAlchemy 2.0 typed style (`Mapped[...]`, `mapped_column`), Pydantic v2 (`model_config = ConfigDict(from_attributes=True)`), type hints + docstrings on public functions, `logging` not `print`. Sync SQLAlchemy sessions; route functions may be `def` (sync) — preferred because DB is sync.
- Lint: `ruff` config lives in `backend/pyproject.toml` (line-length 110, target py312, select E,F,I,B,UP,SIM).

---

## 2. Database models (`backend/app/models/`)

`app/database.py`: `class Base(DeclarativeBase)`, `engine` (`connect_args={"check_same_thread": False}` when sqlite; enable `PRAGMA foreign_keys=ON` on sqlite connect via event listener so cascades work), `SessionLocal`, `get_db()` generator.

`app/models/base.py`: `JSONType`, `TimestampMixin` (`created_at` server_default `func.now()`, `updated_at` server_default `func.now()` + `onupdate=func.now()`, both `DateTime(timezone=True)`, not null), `utcnow()` helper.

`app/models/__init__.py` re-exports every model and enum below (Alembic imports `app.models`).

Enums (`app/models/enums.py`, all `class X(str, enum.Enum)`):
- `QuestionType`: rating, nps, short_text, long_text, single_choice, multiple_choice
- `ResponseSource`: link, qr
- `AnalysisStatus`: pending, completed, failed, skipped
- `SentimentLabel`: positive, neutral, negative

| Model / table | Columns |
|---|---|
| `User` / `users` (+Timestamp) | id int pk; email str(255) unique index not null; hashed_password str(255) null; full_name str(120) null; company_name str(120) null; is_active bool default True; is_verified bool default False; is_admin bool default False; oauth_provider str(20) null; oauth_id str(255) null index. rel: `forms` (cascade all, delete-orphan), `refresh_tokens` (cascade) |
| `RefreshToken` / `refresh_tokens` | id; user_id FK users.id ondelete CASCADE index; token_hash str(64) unique; expires_at DateTime(tz); revoked bool default False; created_at server_default now |
| `Form` / `forms` (+Timestamp) | id; user_id FK users CASCADE index; title str(200); description Text null; slug str(32) unique index; thank_you_message str(500) default "Thanks for your feedback!"; logo_url str(500) null; is_active bool default True. rel: `owner`, `questions` (order_by position, cascade all, delete-orphan), `responses` (cascade all, delete-orphan, passive_deletes) |
| `Question` / `questions` | id; form_id FK forms CASCADE index; type Enum(QuestionType); label str(300); help_text str(500) null; is_required bool default False; choices JSONType null (list[str]); scale_max int null (rating only, 3–10, default 5); position int. rel: `form` |
| `Response` / `responses` | id; form_id FK forms CASCADE; respondent_name str(120) null; respondent_email str(255) null; source Enum(ResponseSource) default link; ip_hash str(64) null; user_agent str(300) null; submitted_at DateTime(tz) server_default now not null. Index `ix_responses_form_submitted (form_id, submitted_at)`. rel: `form`, `answers` (cascade), `sentiment` (uselist=False, cascade) |
| `Answer` / `answers` | id; response_id FK responses CASCADE index; question_id FK questions CASCADE index; value_text Text null; value_number int null; value_choices JSONType null (list[str]). rel: `response`, `question` |
| `SentimentAnalysis` / `sentiment_analyses` | id; response_id FK responses CASCADE **unique**; status Enum(AnalysisStatus) default pending index; label Enum(SentimentLabel) null index; score float null; confidence float null; topics JSONType not null default list; summary str(300) null; model str(100) null; error Text null; analyzed_at DateTime(tz) null; created_at server_default now. rel: `response` |

Alembic: `backend/alembic.ini` (`script_location = alembic`, url taken from `settings.DATABASE_URL` in env.py, not the ini), `backend/alembic/env.py` imports `app.models` and uses `Base.metadata`, `render_as_batch=True` when sqlite. One revision `0001_initial` creating all tables. Must pass `alembic upgrade head` and `alembic downgrade base` on SQLite.

---

## 3. Shared backend modules (owned by BACKEND-FOUNDATION)

- `app/main.py`: FastAPI(title=settings.APP_NAME, version="1.0.0"); CORS from `settings.allowed_origins`; slowapi limiter wired (`app.state.limiter`, `RateLimitExceeded` handler → 429 `{detail}`); `AppException` handler; includes ALL routers below with prefix `/api/v1`; `GET /health` → `{"status": "healthy"}`. Must import cleanly even before module agents fill routers.
- `app/exceptions.py`: `AppException(message, code, status_code)`, `NotFoundError(resource)` 404, `ConflictError` 409, `BadRequestError` 400, `UnauthorizedError` 401, `GoneError` 410.
- `app/rate_limit.py`: `limiter = Limiter(key_func=get_remote_address, enabled=settings.RATE_LIMIT_ENABLED)`.
- `app/auth/security.py`: `hash_password`, `verify_password` (bcrypt directly, no passlib), `create_access_token(user_id: int) -> str` (PyJWT, claims sub=str(id), type="access", exp, iat), `decode_access_token(token) -> int | None` (user id), `generate_refresh_token() -> str` (`secrets.token_urlsafe(48)`), `hash_token(token) -> str` (sha256 hex), `hash_ip(ip: str | None) -> str | None` (sha256 of `IP_HASH_SALT + ip`).
- `app/auth/dependencies.py`: `get_current_user(credentials = Depends(HTTPBearer(auto_error=False)), db = Depends(get_db)) -> User` → 401 `{"detail": "Not authenticated"}` if missing/invalid/inactive.
- `app/services/ownership.py`: `get_owned_form_or_404(db, form_id, user) -> Form`, `get_owned_response_or_404(db, response_id, user) -> Response` (joins Form, checks `Form.user_id == user.id`).
- `app/schemas/common.py`: generic `Paginated[T]` (pydantic generic BaseModel), `PaginationParams` dependency (page, page_size).
- `app/utils/slug.py`: `generate_slug() -> str` (10 chars, lowercase letters+digits via `secrets.choice`).
- `app/utils/urls.py`: `public_form_url(slug) -> f"{FRONTEND_URL}/f/{slug}"`, `qr_target_url(slug) -> public_form_url + "?src=qr"`.
- Router skeleton files (each exports `router = APIRouter(prefix=..., tags=[...])` with no endpoints), filled later by module agents:
  `routers/auth.py` (prefix `/auth`), `routers/forms.py` (`/forms`), `routers/sharing.py` (`/forms`, tag sharing), `routers/public.py` (`/public`), `routers/responses.py` (no prefix; paths `/forms/{id}/responses`, `/responses/{id}`), `routers/sentiment.py` (no prefix), `routers/analytics.py` (`/analytics`).
- `backend/pyproject.toml` (ruff + pytest config: `testpaths=["tests"]`, `pythonpath=["."]`), `backend/.env.example`.

---

## 4. API contract

### Shared schemas
```
UserOut        { id, email, full_name|null, company_name|null, is_active, is_verified, is_admin, oauth_provider|null, created_at }
TokenPair      { access_token, refresh_token, token_type: "bearer" }
QuestionIn     { id?: int (existing question to keep/update), type: QuestionType, label (1–300), help_text?: str|null,
                 is_required: bool=false, choices?: str[]|null, scale_max?: int|null }
QuestionOut    { id, type, label, help_text|null, is_required, choices|null, scale_max|null, position }
FormCreate     { title (1–200), description?: str|null, thank_you_message?: str (≤500), questions: QuestionIn[] (1–50) }
FormUpdate     = FormCreate (full replace semantics, see rules)
FormOut        { id, title, description|null, slug, thank_you_message, logo_url|null, is_active, created_at, updated_at,
                 public_url, questions: QuestionOut[] }
FormSummary    { id, title, description|null, slug, is_active, created_at, updated_at, public_url,
                 question_count, response_count, avg_sentiment_score: float|null }
SentimentOut   { status, label|null, score|null, confidence|null, topics: str[], summary|null, model|null, error|null, analyzed_at|null }
AnswerIn       { question_id, value_text?: str|null, value_number?: int|null, value_choices?: str[]|null }
AnswerOut      { question_id, question_label, question_type, value_text|null, value_number|null, value_choices|null }
ResponseSummary{ id, form_id, respondent_name|null, respondent_email|null, source, submitted_at,
                 rating: int|null (first rating answer), rating_max: int|null, nps: int|null (first nps answer),
                 excerpt: str|null (first non-empty text answer, ≤200 chars), sentiment: SentimentOut|null }
ResponseDetail = ResponseSummary + { form_title, answers: AnswerOut[] (ordered by question position) }
PublicForm     { slug, title, description|null, logo_url|null, thank_you_message, questions: QuestionOut[] }
```

### Question/answer rules
- Form must have ≥1 question. `single_choice`/`multiple_choice`: `choices` 2–20 unique non-empty strings (≤100 chars). `rating`: `scale_max` 3–10, default 5. `nps`: scale is always 0–10, `choices`/`scale_max` null. Text types: `choices`/`scale_max` null.
- `position` = index in the submitted `questions` array.
- Update (PUT) semantics: questions with an `id` belonging to this form are updated in place (answers kept); questions without `id` are created; existing questions not present are deleted (their answers cascade). Changing an existing question's `type` is allowed only if it has no answers, else 409.
- Answer validation on submit (422 `{detail: "<message>"}` naming the question label): rating → `value_number` 1..scale_max; nps → 0..10; short_text → `value_text` ≤500 chars; long_text ≤5000; single_choice → `value_text` ∈ choices; multiple_choice → `value_choices` non-empty subset of choices. Required question missing/empty → 422. Unknown question_id → 422. Duplicate question_id → 422. Empty optional answers are dropped (not stored). `respondent_email` validated as email if provided.

### Endpoints

**Auth** (`routers/auth.py`, BACKEND-A)
| Method | Path | Body / Query | Response |
|---|---|---|---|
| POST | /auth/register | `{email, password (8–128), full_name?, company_name?}` | 201 TokenPair; 409 if email exists. Rate-limited `RATE_LIMIT_AUTH` |
| POST | /auth/login | JSON `{email, password}` | 200 TokenPair; 401 `Invalid email or password` (also for OAuth-only users / inactive). Rate-limited |
| POST | /auth/refresh | `{refresh_token}` | 200 TokenPair (old token revoked = rotation); 401 if unknown/revoked/expired |
| POST | /auth/logout | `{refresh_token}` | 204 (idempotent) |
| GET | /auth/me | — | UserOut |
| PUT | /auth/me | `{full_name?, company_name?}` | UserOut |
| GET | /auth/google | — | 503 `{detail:"Google sign-in is not configured"}` if not configured; else 307 redirect to Google with `state` = random value also set in httponly cookie `oauth_state` (10 min, samesite=lax) |
| GET | /auth/google/callback | `code`, `state` | Verify state == cookie (else redirect `{FRONTEND_URL}/login?error=oauth_state`); exchange code (httpx), fetch userinfo; require verified email; find user by oauth_id, else by email (link: set oauth_provider/oauth_id), else create (`is_verified=True`, no password). Redirect 302 to `{FRONTEND_URL}/auth/callback#access_token=..&refresh_token=..`. Any failure → `{FRONTEND_URL}/login?error=oauth_failed`. Delete the state cookie. |

**Forms** (`routers/forms.py`, BACKEND-A) — all require auth
| Method | Path | Body / Query | Response |
|---|---|---|---|
| GET | /forms | `page, page_size, search?` | Paginated[FormSummary], newest first. Counts via aggregate subqueries (no N+1) |
| POST | /forms | FormCreate | 201 FormOut (unique slug generated, retry on collision) |
| GET | /forms/{form_id} | — | FormOut |
| PUT | /forms/{form_id} | FormUpdate | FormOut |
| DELETE | /forms/{form_id} | — | 204 |
| POST | /forms/{form_id}/duplicate | — | 201 FormOut (title + " (copy)", new slug, questions copied, no responses) |
| PATCH | /forms/{form_id}/status | `{is_active: bool}` | FormOut |

**Sharing** (`routers/sharing.py`, BACKEND-A) — auth
| Method | Path | Query | Response |
|---|---|---|---|
| GET | /forms/{form_id}/share | — | `{slug, public_url, qr_target_url, qr_png_path, qr_svg_path}` (paths are API-relative, e.g. `/api/v1/forms/3/qr?format=png`) |
| GET | /forms/{form_id}/qr | `format=png\|svg` (default png), `size` 256–2048 (default 512), `download: bool=false` | image bytes; `image/png` or `image/svg+xml`; when download, `Content-Disposition: attachment; filename="feedbackhub-{slug}-qr.{ext}"`. Encodes `qr_target_url(slug)`. Error correction M, border 2. SVG must scale to `size` (set width/height attrs). |

**Public** (`routers/public.py`, BACKEND-B) — NO auth
| Method | Path | Body / Query | Response |
|---|---|---|---|
| GET | /public/forms/{slug} | — | PublicForm; 404 unknown; 410 `{detail: "This form is no longer accepting responses"}` if closed |
| POST | /public/forms/{slug}/responses | query `src` (`qr` → source qr, else link); body `{respondent_name?, respondent_email?, answers: AnswerIn[]}` | 201 `{id, thank_you_message}`; creates Response (ip_hash from client IP, user_agent truncated 300) + Answers + `SentimentAnalysis(status=pending)` then `background_tasks.add_task(sentiment_service.run_analysis, response_id)`. 404/410/422 as above. Rate-limited `RATE_LIMIT_PUBLIC_SUBMIT` per IP → 429 |

**Responses** (`routers/responses.py`, BACKEND-B) — auth
| Method | Path | Query | Response |
|---|---|---|---|
| GET | /forms/{form_id}/responses | `page, page_size, sentiment?(positive\|neutral\|negative\|pending\|failed\|skipped), source?, min_rating?, max_rating?, date_from?, date_to? (YYYY-MM-DD, inclusive), q?` | Paginated[ResponseSummary], newest first. Eager-load answers+questions+sentiment (selectinload). `q` searches answer value_text, respondent_name, respondent_email. Rating filters match responses that have a rating answer within range |
| GET | /responses/{response_id} | — | ResponseDetail |
| DELETE | /responses/{response_id} | — | 204 |

**Sentiment** (`routers/sentiment.py`, BACKEND-B) — auth
| Method | Path | Response |
|---|---|---|
| POST | /responses/{response_id}/analyze | 202 SentimentOut (row reset to pending, background re-run) |
| POST | /forms/{form_id}/analyze-pending | 202 `{queued: int}` (all pending/failed rows of that form re-queued) |

Sentiment service (`services/sentiment_service.py`):
- `class SentimentResult(BaseModel)`: label Literal positive/neutral/negative; score float [-1,1]; confidence float [0,1]; topics list[str] (≤5, each lowercased, ≤40 chars); summary str (≤300).
- `class SentimentAnalyzer(Protocol)`: `def analyze(self, payload: str) -> SentimentResult`.
- `OpenAISentimentAnalyzer` uses `openai.OpenAI(api_key, timeout=settings.OPENAI_TIMEOUT_SECONDS)`, `client.chat.completions.create(model=settings.OPENAI_MODEL, response_format={"type": "json_object"}, temperature=0, messages=[system, user])`, parses JSON → `SentimentResult.model_validate`.
- `get_analyzer() -> SentimentAnalyzer | None` (None when `not settings.openai_enabled`); `set_analyzer(analyzer | None)` override for tests (module-level variable checked first).
- `build_payload(response) -> str | None`: lines `"<question label>: <value>"` for text/choice answers plus `"Rating: x/max"`, `"NPS: n/10"`; returns None if there is no text and no rating/nps.
- `analyze_response(db, response_id) -> SentimentAnalysis` (sync, uses given session): payload None → skipped; analyzer None → skipped (error "OpenAI not configured"); exception/validation error → failed (error message, logged); success → completed with fields, `model`, `analyzed_at`.
- `run_analysis(response_id)`: background entrypoint; opens `app.database.SessionLocal()` **looked up at call time** (`from app import database; database.SessionLocal()`) so tests can patch it; closes session.

**Analytics** (`routers/analytics.py`, BACKEND-B) — auth; common query: `form_id?` (must be owned, else 404), `date_from?`, `date_to?` (default: last 30 days ending today UTC, inclusive). Only the current user's forms.
| Path | Response |
|---|---|
| GET /analytics/overview | `{ total_responses, avg_rating: float\|null (ratings normalized to 0–5 = value/scale_max*5, 2 decimals), nps: int\|null (round(%promoters 9–10 − %detractors 0–6) over nps answers), positive_pct, neutral_pct, negative_pct (floats 0–100, 1 decimal, over completed analyses; 0 when none), analyzed_count, date_from, date_to }` |
| GET /analytics/trends `interval=day\|week` | `{ interval, points: [{ date: "YYYY-MM-DD" (week = Monday), responses: int, avg_score: float\|null }] }` zero-filled across the whole range |
| GET /analytics/sentiment | `{ positive, neutral, negative, pending, failed, skipped }` ints (pending/failed/skipped by status; labels for completed) |
| GET /analytics/topics `limit=10 (1–50)` | `{ items: [{ topic, count, positive, neutral, negative }] }` sorted by count desc |
| GET /analytics/questions/{question_id} | `{ question_id, form_id, type, label, total_answers, distribution: [{ value: str, count: int }], recent_text: str[] }` — rating: values "1".."scale_max"; nps: "0".."10"; choices: each choice (multiple_choice counts each selection); text types: distribution [] and `recent_text` up to 10 latest. Question must belong to an owned form else 404. Date filters apply |
| GET /analytics/sources | `{ link: int, qr: int }` |

---

## 5. Frontend contract (`frontend/`)

- Vite + React 18/19 + TypeScript **strict**, dev server port **5173**. Env: `VITE_API_URL` (default `http://localhost:8000`). Scripts in package.json: `dev`, `build` (`tsc -b && vite build`), `preview`, `lint` (eslint), `type-check` (`tsc -b --noEmit` or `tsc --noEmit -p tsconfig.app.json`), `test` (`vitest run`).
- Libraries: `@mantine/core @mantine/hooks @mantine/form @mantine/notifications @mantine/dates dayjs @mantine/charts recharts @tabler/icons-react @tanstack/react-query axios react-router-dom @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities`; dev: `vitest @testing-library/react @testing-library/jest-dom @testing-library/user-event jsdom postcss postcss-preset-mantine postcss-simple-vars`. Use the Mantine major that npm installs; follow its docs/API (import each package's `styles.css` in `main.tsx`).
- Styling: Mantine components/props + theme (`src/theme.ts`, primaryColor "indigo", radius md, font Inter/system). No inline `style={{}}` objects except where Mantine requires; CSS modules allowed. No Tailwind, no Chakra, no framer-motion. (The skill file's GlassCard/GradientButton are Tailwind-specific — not used; Mantine `Card`/`Button variant="gradient"` give the polished look.)
- Tokens: `localStorage` keys `access_token`, `refresh_token`.
- `src/services/api.ts`: axios instance `api` with baseURL `${VITE_API_URL}/api/v1`; request interceptor adds bearer; response interceptor on 401 (not for `/auth/login`, `/auth/register`, `/auth/refresh`) does a single shared refresh (queue concurrent requests), retries once; on refresh failure clears tokens and redirects to `/login`. Export `getErrorMessage(err: unknown): string` (reads `response.data.detail`, handles 422 arrays).
- `src/types/index.ts`: ALL API types from §4 (snake_case), plus `QuestionType`, `ResponseSource`, `AnalysisStatus`, `SentimentLabel` string unions and `Paginated<T>`. No `any`.
- `src/context/AuthContext.tsx`: `AuthProvider`, `useAuth()` → `{ user, isLoading, login(email,password), register(data), logout(), setTokens(access, refresh), refreshUser() }`. logout calls `/auth/logout` with refresh token (ignore errors) then clears.
- Routes (`src/App.tsx`):
  - Public, no shell: `/login`, `/register`, `/auth/callback`, `/f/:slug`, `/f/:slug/thanks`, `/forms/:formId/poster` (protected but no shell, printable)
  - Protected inside `AppLayout` (Mantine AppShell: navbar links Dashboard `/dashboard`, Forms `/forms`, Settings `/settings`; header with logo "FeedbackHub" + user menu: Profile `/profile`, Logout): `/dashboard`, `/forms`, `/forms/new`, `/forms/:formId`, `/forms/:formId/edit`, `/forms/:formId/responses`, `/responses/:responseId`, `/profile`, `/settings`
  - `/` → redirect `/dashboard`; `*` → NotFoundPage.
  - Pages are lazy-loaded (`React.lazy`) for code splitting.
- Page files (`src/pages/`): `LoginPage, RegisterPage, OAuthCallbackPage, ProfilePage, SettingsPage, FormsListPage, FormBuilderPage, FormOverviewPage, QrPosterPage, PublicFormPage, ThankYouPage, ResponsesInboxPage, ResponseDetailPage, DashboardPage, NotFoundPage` — each `export default function XPage()`.
- Shared components (FRONTEND-FOUNDATION): `components/common/PageHeader.tsx` (title, description, actions), `components/common/EmptyState.tsx` (icon, title, description, action), `components/common/LoadingState.tsx`, `components/common/ErrorState.tsx` (message, onRetry), `components/common/SentimentBadge.tsx` (props `sentiment: SentimentOut | null`; completed → colored badge positive=teal, neutral=gray, negative=red; pending → "Analyzing…" with Loader; failed → orange "Analysis failed"; skipped/null → gray "No sentiment"), `components/common/TopicChips.tsx`, `lib/format.ts` (`formatDate`, `formatDateTime`, `formatRelative`, `formatPercent`), `lib/constants.ts` (question type labels + icons map).
- Respondent-provided text is rendered as plain text only (never `dangerouslySetInnerHTML`).
- QR images require auth, so fetch them with `api.get(path, { responseType: 'blob' })` and use `URL.createObjectURL` (revoke on unmount); download via a temporary `<a download>`.
- Data fetching via TanStack Query hooks in `src/hooks/`; errors shown with `@mantine/notifications` (`notifications.show({ color: 'red', ... })`).

---

## 6. File ownership (who writes what)

| Agent | Owns |
|---|---|
| ORCHESTRATOR | `backend/app/config.py`, `backend/requirements*.txt`, `PRPs/*`, root `README.md` |
| DATABASE-AGENT | `backend/app/database.py`, `backend/app/models/**`, `backend/alembic.ini`, `backend/alembic/**` |
| BACKEND-FOUNDATION | `backend/app/main.py`, `backend/app/__init__.py`, `exceptions.py`, `rate_limit.py`, `auth/__init__.py`, `auth/security.py`, `auth/dependencies.py`, `services/__init__.py`, `services/ownership.py`, `schemas/__init__.py`, `schemas/common.py`, `utils/**`, `routers/__init__.py` + all router skeletons, `backend/pyproject.toml`, `backend/.env.example` |
| DEVOPS | `backend/Dockerfile`, `backend/.dockerignore`, `frontend/Dockerfile`, `frontend/nginx.conf`, `frontend/.dockerignore`, `docker-compose.yml`, `docker-compose.dev.yml`, root `.env.example`, root `.gitignore`, `.github/workflows/ci.yml` |
| FRONTEND-FOUNDATION | everything in `frontend/` config (package.json, vite/ts/eslint/postcss configs, index.html), `src/main.tsx`, `src/App.tsx`, `src/theme.ts`, `src/vite-env.d.ts`, `src/services/api.ts`, `src/types/**`, `src/context/**`, `src/components/auth/ProtectedRoute.tsx`, `src/components/layout/**`, `src/components/common/**`, `src/lib/**`, placeholder files for every page |
| BACKEND-A (Phase 2) | `routers/auth.py`, `routers/forms.py`, `routers/sharing.py`, `schemas/auth.py`, `schemas/user.py`, `schemas/form.py`, `schemas/sharing.py`, `services/auth_service.py`, `services/form_service.py`, `services/qr_service.py`, `auth/google.py` |
| BACKEND-B (Phase 2) | `routers/public.py`, `routers/responses.py`, `routers/sentiment.py`, `routers/analytics.py`, `schemas/response.py`, `schemas/sentiment.py`, `schemas/analytics.py`, `services/response_service.py`, `services/sentiment_service.py`, `services/analytics_service.py`, `backend/scripts/seed.py` |
| FRONTEND-A (Phase 2) | pages Login, Register, OAuthCallback, Profile, Settings, FormsList, FormBuilder, FormOverview, QrPoster; `components/auth/*` (except ProtectedRoute), `components/forms/**`, `components/sharing/**`; `services/authService.ts`, `services/forms.ts`, `services/sharing.ts`; `hooks/useForms.ts`, `hooks/useSharing.ts` |
| FRONTEND-B (Phase 2) | pages PublicForm, ThankYou, ResponsesInbox, ResponseDetail, Dashboard; `components/public/**`, `components/responses/**`, `components/analytics/**`; `services/public.ts`, `services/responses.ts`, `services/analytics.ts`; `hooks/useResponses.ts`, `hooks/useAnalytics.ts`, `hooks/usePublicForm.ts` |
| TEST (Phase 3) | `backend/tests/**`, `frontend/src/__tests__/**`, `frontend/vitest` setup |

If you need a change in a file you don't own, do NOT edit it — note it in your final report under "Requests for other owners".
