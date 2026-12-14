"""Analytics endpoints for the dashboard (scoped to the current user's forms)."""

from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.models import User
from app.schemas.analytics import (
    OverviewOut,
    QuestionStatsOut,
    SentimentCountsOut,
    SourcesOut,
    TopicsOut,
    TrendsOut,
)
from app.services import analytics_service
from app.services.analytics_service import Scope

router = APIRouter(prefix="/analytics", tags=["analytics"])


def get_scope(
    form_id: int | None = Query(default=None, description="Restrict to one owned form"),
    date_from: date | None = Query(default=None, description="YYYY-MM-DD, inclusive (default: 29 days ago)"),
    date_to: date | None = Query(default=None, description="YYYY-MM-DD, inclusive (default: today UTC)"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Scope:
    """Common analytics query params resolved into a validated scope."""
    return analytics_service.resolve_scope(db, current_user, form_id, date_from, date_to)


@router.get("/overview", response_model=OverviewOut)
def overview(scope: Scope = Depends(get_scope), db: Session = Depends(get_db)) -> OverviewOut:
    """Headline KPIs: total responses, average rating (0-5), NPS and sentiment split."""
    return analytics_service.overview(db, scope)


@router.get("/trends", response_model=TrendsOut)
def trends(
    interval: Literal["day", "week"] = Query(default="day"),
    scope: Scope = Depends(get_scope),
    db: Session = Depends(get_db),
) -> TrendsOut:
    """Responses and average sentiment score per day or week, zero-filled."""
    return analytics_service.trends(db, scope, interval)


@router.get("/sentiment", response_model=SentimentCountsOut)
def sentiment(scope: Scope = Depends(get_scope), db: Session = Depends(get_db)) -> SentimentCountsOut:
    """Sentiment label counts plus pending/failed/skipped analysis counts."""
    return analytics_service.sentiment_counts(db, scope)


@router.get("/topics", response_model=TopicsOut)
def topics(
    limit: int = Query(default=10, ge=1, le=50),
    scope: Scope = Depends(get_scope),
    db: Session = Depends(get_db),
) -> TopicsOut:
    """Most frequent topics with a per-sentiment breakdown."""
    return analytics_service.topics(db, scope, limit)


@router.get("/questions/{question_id}", response_model=QuestionStatsOut)
def question_stats(
    question_id: int,
    scope: Scope = Depends(get_scope),
    db: Session = Depends(get_db),
) -> QuestionStatsOut:
    """Answer distribution or recent text answers for one question of an owned form."""
    return analytics_service.question_stats(db, scope, question_id)


@router.get("/sources", response_model=SourcesOut)
def sources(scope: Scope = Depends(get_scope), db: Session = Depends(get_db)) -> SourcesOut:
    """Responses per acquisition source (link vs QR)."""
    return analytics_service.sources(db, scope)
