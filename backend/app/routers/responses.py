"""Responses inbox endpoints: list a form's responses, view and delete a response."""

from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.models import ResponseSource, User
from app.schemas.common import Paginated, PaginationParams
from app.schemas.response import ResponseDetail, ResponseSummary
from app.services import response_service
from app.services.ownership import get_owned_form_or_404, get_owned_response_or_404

router = APIRouter(tags=["responses"])

SentimentFilter = Literal["positive", "neutral", "negative", "pending", "failed", "skipped"]


@router.get("/forms/{form_id}/responses", response_model=Paginated[ResponseSummary])
def list_form_responses(
    form_id: int,
    pagination: PaginationParams = Depends(),
    sentiment: SentimentFilter | None = Query(default=None),
    source: ResponseSource | None = Query(default=None),
    min_rating: int | None = Query(default=None, ge=0, le=10),
    max_rating: int | None = Query(default=None, ge=0, le=10),
    date_from: date | None = Query(default=None, description="YYYY-MM-DD, inclusive (UTC)"),
    date_to: date | None = Query(default=None, description="YYYY-MM-DD, inclusive (UTC)"),
    q: str | None = Query(default=None, max_length=200, description="Search answers, name and email"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Paginated[ResponseSummary]:
    """List a form's responses, newest first, with optional filters and search."""
    form = get_owned_form_or_404(db, form_id, current_user)
    filters = response_service.ResponseFilters(
        sentiment=sentiment,
        source=source,
        min_rating=min_rating,
        max_rating=max_rating,
        date_from=date_from,
        date_to=date_to,
        q=q,
    )
    items, total = response_service.list_responses(db, form, filters, pagination)
    return Paginated[ResponseSummary](
        items=[response_service.to_summary(r) for r in items],
        total=total,
        page=pagination.page,
        page_size=pagination.page_size,
    )


@router.get("/responses/{response_id}", response_model=ResponseDetail)
def get_response(
    response_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ResponseDetail:
    """Return a single response with all answers and its sentiment."""
    response = response_service.get_response_detail(db, response_id, current_user)
    return response_service.to_detail(response)


@router.delete("/responses/{response_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_response(
    response_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> None:
    """Delete a response (its answers and sentiment analysis are removed too)."""
    response = get_owned_response_or_404(db, response_id, current_user)
    response_service.delete_response(db, response)
