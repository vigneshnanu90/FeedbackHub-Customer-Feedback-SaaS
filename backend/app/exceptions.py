"""Application exception hierarchy.

Raise these from services/routers; ``app.main`` converts them to JSON
responses of the form ``{"detail": message, "code": CODE}``.
"""


class AppException(Exception):
    """Base application error carrying an HTTP status and a machine-readable code."""

    def __init__(self, message: str, code: str = "APP_ERROR", status_code: int = 500) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


class NotFoundError(AppException):
    """404 - resource missing (or owned by another user)."""

    def __init__(self, resource: str = "Resource") -> None:
        super().__init__(f"{resource} not found", "NOT_FOUND", 404)


class ConflictError(AppException):
    """409 - request conflicts with current state."""

    def __init__(self, message: str = "Conflict") -> None:
        super().__init__(message, "CONFLICT", 409)


class BadRequestError(AppException):
    """400 - malformed or semantically invalid request."""

    def __init__(self, message: str = "Bad request") -> None:
        super().__init__(message, "BAD_REQUEST", 400)


class UnauthorizedError(AppException):
    """401 - missing or invalid credentials."""

    def __init__(self, message: str = "Not authenticated") -> None:
        super().__init__(message, "UNAUTHORIZED", 401)


class GoneError(AppException):
    """410 - resource exists but is no longer available."""

    def __init__(self, message: str = "Gone") -> None:
        super().__init__(message, "GONE", 410)
