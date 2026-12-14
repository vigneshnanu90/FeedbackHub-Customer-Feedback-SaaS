"""Ownership-checked lookups. Resources owned by other users yield 404 (never 403)."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.exceptions import NotFoundError
from app.models import Form, Response, User


def get_owned_form_or_404(db: Session, form_id: int, user: User) -> Form:
    """Return the form with ``form_id`` if it belongs to ``user``; else raise NotFoundError("Form")."""
    form = db.scalar(select(Form).where(Form.id == form_id, Form.user_id == user.id))
    if form is None:
        raise NotFoundError("Form")
    return form


def get_owned_response_or_404(db: Session, response_id: int, user: User) -> Response:
    """Return the response if its form belongs to ``user``; else raise NotFoundError("Response")."""
    response = db.scalar(
        select(Response)
        .join(Form, Response.form_id == Form.id)
        .where(Response.id == response_id, Form.user_id == user.id)
    )
    if response is None:
        raise NotFoundError("Response")
    return response
