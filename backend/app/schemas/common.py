"""Shared schemas: generic paginated envelope and pagination query dependency."""

from fastapi import Query
from pydantic import BaseModel


class Paginated[T](BaseModel):
    """Paginated list response: ``{items, total, page, page_size}``."""

    items: list[T]
    total: int
    page: int
    page_size: int


class PaginationParams:
    """FastAPI dependency parsing ``page`` (>=1, default 1) and ``page_size`` (1-100, default 20).

    Usage: ``pagination: PaginationParams = Depends()``.
    """

    def __init__(
        self,
        page: int = Query(1, ge=1, description="Page number (1-based)"),
        page_size: int = Query(20, ge=1, le=100, description="Items per page"),
    ) -> None:
        self.page = page
        self.page_size = page_size

    @property
    def offset(self) -> int:
        """Number of rows to skip for the current page."""
        return (self.page - 1) * self.page_size

    @property
    def limit(self) -> int:
        """Alias for ``page_size`` (rows per page)."""
        return self.page_size
