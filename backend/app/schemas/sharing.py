"""Sharing schemas (public link + QR code endpoints)."""

from pydantic import BaseModel


class ShareInfo(BaseModel):
    """Everything the UI needs to share a form: public URL, QR target and API-relative QR image paths."""

    slug: str
    public_url: str
    qr_target_url: str
    qr_png_path: str
    qr_svg_path: str
