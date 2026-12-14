"""Seed a demo account with two forms and ~50 analyzed responses.

Run from ``backend/`` (after ``alembic upgrade head``)::

    .venv/Scripts/python.exe -m scripts.seed

Idempotent: if the demo user already exists, its forms (and their responses) are deleted and
recreated, so dates always cover the last 30 days. Sentiment rows are pre-filled as completed so the
dashboard is populated without an OpenAI key.
"""

from __future__ import annotations

import logging
import random
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app import database
from app.auth.security import hash_password
from app.models import (
    AnalysisStatus,
    Answer,
    Form,
    Question,
    QuestionType,
    Response,
    ResponseSource,
    SentimentAnalysis,
    SentimentLabel,
    User,
    utcnow,
)
from app.utils.slug import generate_slug

logger = logging.getLogger("scripts.seed")

DEMO_EMAIL = "demo@feedbackhub.app"
DEMO_PASSWORD = "Demo1234!"
SEED_MODEL = "seed-data"
RANDOM_SEED = 20261212

FIRST_NAMES = [
    "Ava", "Liam", "Maya", "Noah", "Priya", "Lucas", "Sofia", "Ethan", "Zara", "Owen",
    "Chloe", "Arjun", "Emma", "Mateo", "Hannah", "Leo", "Grace", "Ravi", "Isla", "Daniel",
]  # fmt: skip
STORE_CATEGORIES = ["Groceries", "Electronics", "Clothing", "Home & Garden", "Pharmacy"]
LAST_NAMES = ["Patel", "Nguyen", "Smith", "Garcia", "Kim", "Johnson", "Rossi", "Okafor", "Chen", "Brown"]


@dataclass(frozen=True)
class Template:
    """A realistic response with a matching, pre-computed sentiment analysis."""

    label: SentimentLabel
    score: float
    rating: int
    text: str | None
    topics: list[str] = field(default_factory=list)
    summary: str | None = None
    nps: int | None = None
    choice: str | None = None
    choices: tuple[str, ...] = ()
    location: str | None = None


SUPPORT_TEMPLATES: list[Template] = [
    Template(SentimentLabel.positive, 0.92, 5,
             "Sarah solved my billing issue in ten minutes and explained everything clearly. Fantastic!",
             ["billing", "response time", "staff friendliness"],
             "Billing issue resolved quickly by a friendly, clear agent.", 10, "First contact"),
    Template(SentimentLabel.positive, 0.81, 5,
             "Very quick response on live chat and the agent knew exactly what to do.",
             ["live chat", "response time", "agent knowledge"],
             "Fast live chat support from a knowledgeable agent.", 9, "First contact"),
    Template(SentimentLabel.positive, 0.7, 4,
             "Good experience overall. Took two emails but the problem with my account login is fixed now.",
             ["account access", "email support"],
             "Login problem fixed after two emails; overall good experience.", 8, "After follow-up"),
    Template(SentimentLabel.positive, 0.86, 5,
             "The setup guide they sent was super helpful and the follow-up call was a nice touch.",
             ["onboarding", "documentation", "follow-up"],
             "Helpful setup guide and appreciated follow-up call.", 10, "After follow-up"),
    Template(SentimentLabel.neutral, 0.05, 3,
             "Issue got resolved eventually but I had to repeat my details to three different people.",
             ["handoffs", "resolution time"],
             "Resolved, but customer had to repeat details across handoffs.", 7, "After follow-up"),
    Template(SentimentLabel.neutral, -0.05, 3,
             "Support was polite. The answer was okay, not great, and the help center article was outdated.",
             ["documentation", "staff friendliness"],
             "Polite support with an average answer; help article outdated.", 6, "First contact"),
    Template(SentimentLabel.negative, -0.78, 2,
             "Waited 45 minutes on hold and the call dropped. Nobody called me back.",
             ["wait time", "phone support", "follow-up"],
             "Long hold time, dropped call and no callback.", 3, "Not resolved yet"),
    Template(SentimentLabel.negative, -0.88, 1,
             "My refund has been pending for three weeks and every agent gives me a different answer.",
             ["refunds", "inconsistent answers", "resolution time"],
             "Refund delayed three weeks with inconsistent answers from agents.", 0, "Not resolved yet"),
    Template(SentimentLabel.negative, -0.55, 2,
             "The chatbot kept looping and I could not reach a human for ages.",
             ["chatbot", "escalation"],
             "Chatbot loop made it hard to reach a human agent.", 4, "After follow-up"),
    Template(SentimentLabel.positive, 0.62, 4, None, [], "High satisfaction rating without written comments.",
             9, "First contact"),
    Template(SentimentLabel.neutral, 0.0, 3, None, [], "Average rating without written comments.",
             7, "After follow-up"),
]  # fmt: skip

STORE_TEMPLATES: list[Template] = [
    Template(SentimentLabel.positive, 0.9, 5,
             "Staff in the electronics section were so helpful and found exactly the laptop I wanted.",
             ["staff friendliness", "product availability", "electronics"],
             "Helpful electronics staff found the exact product wanted.",
             choices=("Electronics",), location="Downtown"),
    Template(SentimentLabel.positive, 0.75, 5,
             "Store was clean, well organised and checkout was fast even on a Saturday.",
             ["cleanliness", "checkout speed"],
             "Clean, organised store with fast weekend checkout.",
             choices=("Groceries", "Home & Garden"), location="Riverside Mall"),
    Template(SentimentLabel.positive, 0.66, 4,
             "Great selection of fresh produce. Parking was a bit tight though.",
             ["produce quality", "parking"],
             "Great fresh produce selection; parking slightly limited.",
             choices=("Groceries",), location="Northgate"),
    Template(SentimentLabel.neutral, 0.1, 3,
             "Prices are fine. Could not find the size I needed in the clothing section.",
             ["pricing", "product availability", "clothing"],
             "Prices acceptable but desired clothing size unavailable.",
             choices=("Clothing",), location="Downtown"),
    Template(SentimentLabel.neutral, -0.1, 3,
             "Self checkout machines were half broken, but a staff member helped me out.",
             ["self checkout", "staff friendliness"],
             "Broken self checkouts offset by a helpful staff member.",
             choices=("Groceries", "Pharmacy"), location="Riverside Mall"),
    Template(SentimentLabel.negative, -0.72, 2,
             "Only one register open and the queue was huge. I left without buying anything.",
             ["checkout speed", "staffing", "queues"],
             "Long queue with one register open caused customer to leave.",
             choices=("Home & Garden",), location="Northgate"),
    Template(SentimentLabel.negative, -0.83, 1,
             "The pharmacy counter was closed during posted hours and nobody could tell me why.",
             ["pharmacy", "opening hours", "communication"],
             "Pharmacy closed during posted hours without explanation.",
             choices=("Pharmacy",), location="Downtown"),
    Template(SentimentLabel.negative, -0.6, 2,
             "Shelves in the grocery aisle were empty and the price tags did not match at the till.",
             ["product availability", "pricing", "groceries"],
             "Empty grocery shelves and mismatched price tags.",
             choices=("Groceries",), location="Riverside Mall"),
    Template(SentimentLabel.positive, 0.8, 5,
             "Loved the new home and garden section, lots of inspiration and friendly advice.",
             ["home & garden", "staff friendliness", "store layout"],
             "New home and garden section inspiring with friendly advice.",
             choices=("Home & Garden", "Clothing"), location="Northgate"),
    Template(SentimentLabel.positive, 0.58, 4, None, [], "Good rating without written comments.",
             choices=("Groceries",), location="Downtown"),
]  # fmt: skip


def _support_form(user: User) -> Form:
    return Form(
        owner=user,
        title="Post-Support Survey",
        description="Tell us how our support team did after your recent conversation.",
        slug=generate_slug(),
        thank_you_message="Thanks! Your feedback helps our support team improve.",
        questions=[
            Question(type=QuestionType.rating, label="How satisfied are you with the support you received?",
                     is_required=True, scale_max=5, position=0),
            Question(type=QuestionType.nps, label="How likely are you to recommend us to a friend?",
                     is_required=True, position=1),
            Question(type=QuestionType.long_text, label="Tell us about your experience",
                     help_text="What went well, and what could we have done better?", position=2),
            Question(type=QuestionType.single_choice, label="How was your issue resolved?",
                     choices=["First contact", "After follow-up", "Not resolved yet"], position=3),
        ],
    )  # fmt: skip


def _store_form(user: User) -> Form:
    return Form(
        owner=user,
        title="Store Visit Feedback",
        description="Help us make your next store visit even better.",
        slug=generate_slug(),
        thank_you_message="Thank you for shopping with us!",
        questions=[
            Question(type=QuestionType.rating, label="How would you rate your overall store experience?",
                     is_required=True, scale_max=5, position=0),
            Question(type=QuestionType.multiple_choice, label="What did you shop for today?",
                     choices=list(STORE_CATEGORIES), position=1),
            Question(type=QuestionType.short_text, label="Which store location did you visit?", position=2),
            Question(type=QuestionType.long_text, label="Anything else you'd like to tell us?", position=3),
        ],
    )  # fmt: skip


def _jitter(rng: random.Random, value: int, low: int, high: int) -> int:
    return max(low, min(high, value + rng.choice([-1, 0, 0, 0, 1])))


def _respondent(rng: random.Random) -> tuple[str | None, str | None]:
    if rng.random() < 0.35:
        return None, None
    first, last = rng.choice(FIRST_NAMES), rng.choice(LAST_NAMES)
    email = f"{first.lower()}.{last.lower()}@example.com" if rng.random() < 0.7 else None
    return f"{first} {last}", email


def _submitted_at(rng: random.Random, now: datetime) -> datetime:
    return now - timedelta(days=rng.randint(0, 28), hours=rng.randint(0, 23), minutes=rng.randint(0, 59))


def _analysis(template: Template, rng: random.Random, submitted_at: datetime) -> SentimentAnalysis:
    return SentimentAnalysis(
        status=AnalysisStatus.completed,
        label=template.label,
        score=round(max(-1.0, min(1.0, template.score + rng.uniform(-0.05, 0.05))), 3),
        confidence=round(rng.uniform(0.72, 0.97), 2),
        topics=list(template.topics),
        summary=template.summary,
        model=SEED_MODEL,
        analyzed_at=submitted_at + timedelta(minutes=1),
    )


def _support_response(form: Form, template: Template, rng: random.Random, now: datetime) -> Response:
    rating_q, nps_q, text_q, choice_q = form.questions
    answers = [
        Answer(question=rating_q, value_number=template.rating),
        Answer(question=nps_q, value_number=_jitter(rng, template.nps or 7, 0, 10)),
    ]
    if template.text:
        answers.append(Answer(question=text_q, value_text=template.text))
    if template.choice:
        answers.append(Answer(question=choice_q, value_text=template.choice))
    return _response(form, template, answers, rng, now)


def _store_response(form: Form, template: Template, rng: random.Random, now: datetime) -> Response:
    rating_q, multi_q, location_q, text_q = form.questions
    answers = [Answer(question=rating_q, value_number=template.rating)]
    if template.choices:
        answers.append(Answer(question=multi_q, value_choices=list(template.choices)))
    if template.location:
        answers.append(Answer(question=location_q, value_text=template.location))
    if template.text:
        answers.append(Answer(question=text_q, value_text=template.text))
    return _response(form, template, answers, rng, now)


def _response(
    form: Form, template: Template, answers: list[Answer], rng: random.Random, now: datetime
) -> Response:
    name, email = _respondent(rng)
    submitted_at = _submitted_at(rng, now)
    return Response(
        form=form,
        respondent_name=name,
        respondent_email=email,
        source=ResponseSource.qr if rng.random() < 0.4 else ResponseSource.link,
        user_agent="Mozilla/5.0 (seed data)",
        submitted_at=submitted_at,
        answers=answers,
        sentiment=_analysis(template, rng, submitted_at),
    )


def seed(db: Session, support_count: int = 28, store_count: int = 22) -> User:
    """Create (or reset) the demo user with two forms and analyzed responses. Returns the user."""
    rng = random.Random(RANDOM_SEED)
    now = utcnow()

    user = db.scalar(select(User).where(User.email == DEMO_EMAIL))
    if user is None:
        user = User(email=DEMO_EMAIL, full_name="Demo User", company_name="FeedbackHub Demo Co.")
        db.add(user)
        logger.info("Creating demo user %s", DEMO_EMAIL)
    else:
        db.execute(delete(Form).where(Form.user_id == user.id))
        logger.info("Demo user exists - resetting its forms and responses")
    user.hashed_password = hash_password(DEMO_PASSWORD)
    user.is_active = True
    user.is_verified = True
    db.flush()

    support, store = _support_form(user), _store_form(user)
    db.add_all([support, store])
    db.flush()

    responses = [
        _support_response(support, rng.choice(SUPPORT_TEMPLATES), rng, now) for _ in range(support_count)
    ]
    responses += [_store_response(store, rng.choice(STORE_TEMPLATES), rng, now) for _ in range(store_count)]
    db.add_all(responses)
    db.commit()
    logger.info(
        "Seeded %d responses across forms '%s' (/f/%s) and '%s' (/f/%s)",
        len(responses), support.title, support.slug, store.title, store.slug,
    )  # fmt: skip
    return user


def main() -> None:
    """CLI entrypoint."""
    logging.basicConfig(level=logging.INFO, format="%(levelname)s [%(name)s] %(message)s")
    db = database.SessionLocal()
    try:
        seed(db)
        logger.info("Log in with %s / %s", DEMO_EMAIL, DEMO_PASSWORD)
    finally:
        db.close()


if __name__ == "__main__":
    main()
