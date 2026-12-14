"""Builders for public-facing frontend URLs."""

from app.config import settings


def public_form_url(slug: str) -> str:
    """Return the respondent-facing URL for a form, e.g. ``http://localhost:5173/f/abc123``."""
    return f"{settings.FRONTEND_URL.rstrip('/')}/f/{slug}"


def qr_target_url(slug: str) -> str:
    """Return the URL encoded into a form's QR code (public URL tagged with ``?src=qr``)."""
    return f"{public_form_url(slug)}?src=qr"
