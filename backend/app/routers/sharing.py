"""Share link and QR code endpoints (authenticated; other users' forms are 404)."""

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.models import User
from app.schemas.sharing import ShareInfo
from app.services import qr_service
from app.services.ownership import get_owned_form_or_404
from app.services.qr_service import QrFormat
from app.utils.urls import qr_target_url

router = APIRouter(prefix="/forms", tags=["sharing"])

QR_IMAGE_RESPONSES: dict[int | str, dict] = {
    200: {
        "content": {"image/png": {}, "image/svg+xml": {}},
        "description": "QR code image encoding the form's public URL (tagged ?src=qr)",
    }
}


@router.get("/{form_id}/share", response_model=ShareInfo)
def get_share_info(
    form_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> ShareInfo:
    """Return the public link, QR target URL and API-relative QR image paths of a form."""
    form = get_owned_form_or_404(db, form_id, user)
    return qr_service.build_share_info(form)


@router.get("/{form_id}/qr", response_class=Response, responses=QR_IMAGE_RESPONSES)
def get_qr_code(
    form_id: int,
    fmt: QrFormat = Query(default="png", alias="format", description="Image format"),
    size: int = Query(default=512, ge=256, le=2048, description="Edge length in pixels"),
    download: bool = Query(default=False, description="Send as an attachment"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Render the form's QR code as PNG or SVG, optionally as a download."""
    form = get_owned_form_or_404(db, form_id, user)
    content = qr_service.generate_qr(qr_target_url(form.slug), fmt, size)
    headers = {"Cache-Control": "private, max-age=3600"}
    if download:
        filename = qr_service.download_filename(form.slug, fmt)
        headers["Content-Disposition"] = f'attachment; filename="{filename}"'
    return Response(content=content, media_type=qr_service.media_type(fmt), headers=headers)
