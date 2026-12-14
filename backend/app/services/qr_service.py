"""QR code generation (PNG via Pillow, SVG via qrcode's path factory) and share metadata."""

import io
import logging
import xml.etree.ElementTree as ET
from typing import Literal

import qrcode
import qrcode.constants
from PIL import Image
from qrcode.image.svg import SvgPathImage

from app.models import Form
from app.schemas.sharing import ShareInfo
from app.utils.urls import public_form_url, qr_target_url

logger = logging.getLogger(__name__)

QrFormat = Literal["png", "svg"]

API_PREFIX = "/api/v1"
QR_BORDER = 2
QR_BOX_SIZE = 10
SVG_NAMESPACE = "http://www.w3.org/2000/svg"
MEDIA_TYPES: dict[str, str] = {"png": "image/png", "svg": "image/svg+xml"}

ET.register_namespace("", SVG_NAMESPACE)


def _build_qr(url: str) -> qrcode.QRCode:
    """Create a fitted QR code for ``url`` with error correction M and a 2-module border."""
    qr = qrcode.QRCode(
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=QR_BOX_SIZE,
        border=QR_BORDER,
    )
    qr.add_data(url)
    qr.make(fit=True)
    return qr


def _render_png(qr: qrcode.QRCode, size: int) -> bytes:
    """Render a black-on-white PNG resized (nearest-neighbour, crisp modules) to exactly ``size`` px."""
    image = qr.make_image(fill_color="black", back_color="white").get_image().convert("RGB")
    image = image.resize((size, size), Image.Resampling.NEAREST)
    buffer = io.BytesIO()
    image.save(buffer, format="PNG", optimize=True)
    return buffer.getvalue()


def _render_svg(qr: qrcode.QRCode, size: int) -> bytes:
    """Render an SVG path image whose width/height attributes are ``size`` (viewBox keeps it scalable)."""
    raw = qr.make_image(image_factory=SvgPathImage).to_string()
    root = ET.fromstring(raw)
    root.set("width", str(size))
    root.set("height", str(size))
    return ET.tostring(root, encoding="utf-8", xml_declaration=True)


def generate_qr(url: str, fmt: QrFormat = "png", size: int = 512) -> bytes:
    """Return QR code image bytes encoding ``url`` in the given format at ``size`` pixels."""
    qr = _build_qr(url)
    if fmt == "svg":
        return _render_svg(qr, size)
    return _render_png(qr, size)


def media_type(fmt: QrFormat) -> str:
    """Return the HTTP media type for a QR format."""
    return MEDIA_TYPES[fmt]


def download_filename(slug: str, fmt: QrFormat) -> str:
    """Return the attachment filename for a form's QR code."""
    return f"feedbackhub-{slug}-qr.{fmt}"


def build_share_info(form: Form) -> ShareInfo:
    """Return the public link, QR target and API-relative QR image paths for ``form``."""
    qr_path = f"{API_PREFIX}/forms/{form.id}/qr"
    return ShareInfo(
        slug=form.slug,
        public_url=public_form_url(form.slug),
        qr_target_url=qr_target_url(form.slug),
        qr_png_path=f"{qr_path}?format=png",
        qr_svg_path=f"{qr_path}?format=svg",
    )
