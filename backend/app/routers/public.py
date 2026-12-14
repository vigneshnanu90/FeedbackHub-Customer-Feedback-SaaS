"""Public (unauthenticated) form endpoints: fetch a form by slug and submit a response."""

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.rate_limit import limiter
from app.schemas.response import PublicForm, PublicSubmission, SubmissionResult
from app.services import response_service, sentiment_service

router = APIRouter(prefix="/public", tags=["public"])


def client_ip(request: Request) -> str | None:
    """Client IP as seen by the ASGI server (same value the rate limiter keys on).

    Raw ``X-Forwarded-For`` is deliberately NOT trusted here: anyone could spoof it to dodge
    the limiter. Behind a reverse proxy, uvicorn's ``--proxy-headers --forwarded-allow-ips``
    rewrites ``request.client`` from trusted proxies only.
    """
    return request.client.host if request.client else None


@router.get("/forms/{slug}", response_model=PublicForm)
def get_public_form(slug: str, db: Session = Depends(get_db)) -> PublicForm:
    """Return an active form for respondents. 404 if unknown, 410 if closed."""
    form = response_service.get_public_form(db, slug)
    return PublicForm.model_validate(form)


@router.post("/forms/{slug}/responses", response_model=SubmissionResult, status_code=status.HTTP_201_CREATED)
@limiter.limit(lambda: settings.RATE_LIMIT_PUBLIC_SUBMIT)
def submit_response(
    request: Request,
    slug: str,
    submission: PublicSubmission,
    background_tasks: BackgroundTasks,
    src: str | None = Query(default=None, max_length=20, description="'qr' when opened from a QR code"),
    db: Session = Depends(get_db),
) -> SubmissionResult:
    """Validate and store a response, then queue sentiment analysis in the background."""
    form = response_service.get_public_form(db, slug)
    response = response_service.create_response(
        db,
        form,
        submission,
        source=response_service.source_from_param(src),
        client_ip=client_ip(request),
        user_agent=request.headers.get("user-agent"),
    )
    background_tasks.add_task(sentiment_service.run_analysis, response.id)
    return SubmissionResult(id=response.id, thank_you_message=form.thank_you_message)
