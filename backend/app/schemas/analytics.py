"""Analytics (dashboard) response schemas."""

import datetime as dt
from typing import Literal

from pydantic import BaseModel

from app.models import QuestionType


class OverviewOut(BaseModel):
    """Headline KPIs for the selected forms and date range."""

    total_responses: int
    avg_rating: float | None
    nps: int | None
    positive_pct: float
    neutral_pct: float
    negative_pct: float
    analyzed_count: int
    date_from: dt.date
    date_to: dt.date


class TrendPoint(BaseModel):
    """Responses and average sentiment score for one day (or ISO week starting Monday)."""

    date: dt.date
    responses: int
    avg_score: float | None


class TrendsOut(BaseModel):
    """Zero-filled time series across the requested range."""

    interval: Literal["day", "week"]
    points: list[TrendPoint]


class SentimentCountsOut(BaseModel):
    """Counts of completed analyses per label plus non-completed analyses per status."""

    positive: int
    neutral: int
    negative: int
    pending: int
    failed: int
    skipped: int


class TopicItem(BaseModel):
    """A topic with its overall count and per-label breakdown."""

    topic: str
    count: int
    positive: int
    neutral: int
    negative: int


class TopicsOut(BaseModel):
    """Most frequent topics, sorted by count descending."""

    items: list[TopicItem]


class DistributionItem(BaseModel):
    """Count of answers for one value (rating step, NPS score or choice)."""

    value: str
    count: int


class QuestionStatsOut(BaseModel):
    """Per-question answer statistics."""

    question_id: int
    form_id: int
    type: QuestionType
    label: str
    total_answers: int
    distribution: list[DistributionItem]
    recent_text: list[str]


class SourcesOut(BaseModel):
    """Responses per acquisition channel."""

    link: int
    qr: int
