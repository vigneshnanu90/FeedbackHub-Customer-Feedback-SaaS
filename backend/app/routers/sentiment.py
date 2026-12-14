"""Sentiment re-analysis endpoints."""

from fastapi import APIRouter, BackgroundTasks, Depends, Request, status
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.config import settings
from app.database import get_db
from app.models import User
from app.rate_limit import limiter
from app.schemas.sentiment import QueuedOut, SentimentOut
from app.services import sentiment_service
from app.services.ownership import get_owned_form_or_404, get_owned_response_or_404

router = APIRouter(tags=["sentiment"])


@router.post(
    "/responses/{response_id}/analyze",
    response_model=SentimentOut,
    status_code=status.HTTP_202_ACCEPTED,
)
@limiter.limit(lambda: settings.RATE_LIMIT_ANALYZE)
def reanalyze_response(
    request: Request,
    response_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SentimentOut:
    """Reset a response's analysis to pending and re-run it in the background."""
    response = get_owned_response_or_404(db, response_id, current_user)
    analysis = sentiment_service.queue_reanalysis(db, response)
    background_tasks.add_task(sentiment_service.run_analysis, response.id)
    return SentimentOut.model_validate(analysis)


@router.post(
    "/forms/{form_id}/analyze-pending",
    response_model=QueuedOut,
    status_code=status.HTTP_202_ACCEPTED,
)
@limiter.limit(lambda: settings.RATE_LIMIT_ANALYZE)
def analyze_pending(
    request: Request,
    form_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> QueuedOut:
    """Re-queue a form's failed, stale-pending and missing analyses (max 100 per call)."""
    form = get_owned_form_or_404(db, form_id, current_user)
    response_ids = sentiment_service.queue_pending_for_form(db, form.id)
    for response_id in response_ids:
        background_tasks.add_task(sentiment_service.run_analysis, response_id)
    return QueuedOut(queued=len(response_ids))
