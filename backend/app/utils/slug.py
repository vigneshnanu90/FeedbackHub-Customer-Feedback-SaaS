"""Random public slug generation."""

import secrets
import string

SLUG_ALPHABET = string.ascii_lowercase + string.digits
SLUG_LENGTH = 10


def generate_slug(length: int = SLUG_LENGTH) -> str:
    """Return a cryptographically random slug of lowercase letters and digits (default 10 chars)."""
    return "".join(secrets.choice(SLUG_ALPHABET) for _ in range(length))
