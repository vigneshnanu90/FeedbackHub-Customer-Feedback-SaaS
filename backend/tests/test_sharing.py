"""Share info and QR code endpoints."""

from __future__ import annotations

import io
import xml.etree.ElementTree as ET
from typing import Any

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.services import qr_service
from tests.conftest import AuthUser

PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def test_share_info(client: TestClient, auth_headers: dict[str, str], form: dict[str, Any]) -> None:
    res = client.get(f"/api/v1/forms/{form['id']}/share", headers=auth_headers)
    assert res.status_code == 200
    slug = form["slug"]
    assert res.json() == {
        "slug": slug,
        "public_url": f"http://localhost:5173/f/{slug}",
        "qr_target_url": f"http://localhost:5173/f/{slug}?src=qr",
        "qr_png_path": f"/api/v1/forms/{form['id']}/qr?format=png",
        "qr_svg_path": f"/api/v1/forms/{form['id']}/qr?format=svg",
    }


def test_qr_png_default_size(client: TestClient, auth_headers: dict[str, str], form: dict[str, Any]) -> None:
    res = client.get(f"/api/v1/forms/{form['id']}/qr", headers=auth_headers)
    assert res.status_code == 200
    assert res.headers["content-type"] == "image/png"
    assert res.content.startswith(PNG_MAGIC)
    assert "content-disposition" not in res.headers
    with Image.open(io.BytesIO(res.content)) as img:
        assert img.size == (512, 512)


@pytest.mark.parametrize("size", [256, 300, 2048])
def test_qr_png_exact_size(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], size: int
) -> None:
    res = client.get(f"/api/v1/forms/{form['id']}/qr", params={"size": size}, headers=auth_headers)
    with Image.open(io.BytesIO(res.content)) as img:
        assert img.size == (size, size)


def test_qr_svg(client: TestClient, auth_headers: dict[str, str], form: dict[str, Any]) -> None:
    res = client.get(
        f"/api/v1/forms/{form['id']}/qr", params={"format": "svg", "size": 400}, headers=auth_headers
    )
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("image/svg+xml")
    root = ET.fromstring(res.content)
    assert root.tag.endswith("svg")
    assert root.get("width") == "400" and root.get("height") == "400"
    assert root.get("viewBox")


def test_qr_download_header(client: TestClient, auth_headers: dict[str, str], form: dict[str, Any]) -> None:
    for fmt in ("png", "svg"):
        res = client.get(
            f"/api/v1/forms/{form['id']}/qr", params={"format": fmt, "download": "true"}, headers=auth_headers
        )
        assert (
            res.headers["content-disposition"]
            == f'attachment; filename="feedbackhub-{form["slug"]}-qr.{fmt}"'
        )


@pytest.mark.parametrize("params", [{"size": 255}, {"size": 2049}, {"format": "gif"}])
def test_qr_invalid_params(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], params: dict[str, Any]
) -> None:
    assert (
        client.get(f"/api/v1/forms/{form['id']}/qr", params=params, headers=auth_headers).status_code == 422
    )


def test_sharing_ownership_and_auth(client: TestClient, form: dict[str, Any], other_user: AuthUser) -> None:
    for path in ("share", "qr"):
        assert client.get(f"/api/v1/forms/{form['id']}/{path}", headers=other_user.headers).status_code == 404
        assert client.get(f"/api/v1/forms/{form['id']}/{path}").status_code == 401


def test_qr_encodes_target_url(monkeypatch: pytest.MonkeyPatch) -> None:
    """The QR payload is the public URL tagged with ?src=qr (checked via the builder, no decoder needed)."""
    captured: list[str] = []
    real = qr_service._build_qr

    def spy(url: str):  # type: ignore[no-untyped-def]
        captured.append(url)
        return real(url)

    monkeypatch.setattr(qr_service, "_build_qr", spy)
    qr_service.generate_qr("http://localhost:5173/f/abc?src=qr", "png", 256)
    assert captured == ["http://localhost:5173/f/abc?src=qr"]
    qr = real("http://x")
    assert qr.border == 2


def test_qr_endpoint_uses_qr_target_url(
    client: TestClient, auth_headers: dict[str, str], form: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    captured: list[str] = []
    real = qr_service.generate_qr

    def spy(url: str, fmt: Any = "png", size: int = 512) -> bytes:
        captured.append(url)
        return real(url, fmt, size)

    monkeypatch.setattr(qr_service, "generate_qr", spy)
    client.get(f"/api/v1/forms/{form['id']}/qr", headers=auth_headers)
    assert captured == [f"http://localhost:5173/f/{form['slug']}?src=qr"]
