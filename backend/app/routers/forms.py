"""Form CRUD endpoints (all require authentication; other users' forms are 404)."""

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.models import Form, User
from app.schemas.common import Paginated, PaginationParams
from app.schemas.form import FormCreate, FormOut, FormStatusUpdate, FormSummary, FormUpdate
from app.services import form_service

router = APIRouter(prefix="/forms", tags=["forms"])


@router.get("", response_model=Paginated[FormSummary])
def list_forms(
    pagination: PaginationParams = Depends(),
    search: str | None = Query(default=None, max_length=200, description="Case-insensitive title search"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Paginated[FormSummary]:
    """List the current user's forms, newest first, with question/response counts and avg sentiment."""
    items, total = form_service.list_forms(
        db, user, offset=pagination.offset, limit=pagination.page_size, search=search
    )
    return Paginated[FormSummary](
        items=items, total=total, page=pagination.page, page_size=pagination.page_size
    )


@router.post("", response_model=FormOut, status_code=status.HTTP_201_CREATED)
def create_form(
    data: FormCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Form:
    """Create a form with its questions and a unique public slug."""
    return form_service.create_form(db, user, data)


@router.get("/{form_id}", response_model=FormOut)
def get_form(form_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> Form:
    """Return one of the current user's forms with its questions."""
    return form_service.get_form(db, form_id, user)


@router.put("/{form_id}", response_model=FormOut)
def update_form(
    form_id: int, data: FormUpdate, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Form:
    """Replace a form's fields and question list (questions diffed by id; 409 on answered type change)."""
    return form_service.update_form(db, form_id, user, data)


@router.delete("/{form_id}", status_code=status.HTTP_204_NO_CONTENT, response_class=Response)
def delete_form(
    form_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Response:
    """Delete a form together with its questions and responses."""
    form_service.delete_form(db, form_id, user)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{form_id}/duplicate", response_model=FormOut, status_code=status.HTTP_201_CREATED)
def duplicate_form(
    form_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Form:
    """Copy a form and its questions (without responses) under a new slug."""
    return form_service.duplicate_form(db, form_id, user)


@router.patch("/{form_id}/status", response_model=FormOut)
def set_form_status(
    form_id: int,
    data: FormStatusUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Form:
    """Open or close a form for new responses."""
    return form_service.set_status(db, form_id, user, data.is_active)
