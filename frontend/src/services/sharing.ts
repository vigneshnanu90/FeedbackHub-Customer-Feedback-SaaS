import { api, fetchBlob } from './api';
import type { QrFormat, ShareInfo } from '../types';

/** GET /forms/{id}/share */
export async function getShareInfo(formId: number): Promise<ShareInfo> {
  const { data } = await api.get<ShareInfo>(`/forms/${formId}/share`);
  return data;
}

/** Append query parameters to an API-relative path that may already contain a query string. */
export function withQuery(path: string, params: Record<string, string | number | boolean>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => search.set(key, String(value)));
  const qs = search.toString();
  if (!qs) return path;
  return `${path}${path.includes('?') ? '&' : '?'}${qs}`;
}

/** Fetch the (auth-protected) QR image at `path` as a Blob. */
export async function fetchQrBlob(path: string, size?: number): Promise<Blob> {
  return fetchBlob(size ? withQuery(path, { size }) : path);
}

/** Trigger a browser download for a Blob via a temporary <a download>. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Download the QR code for a form as PNG or SVG. */
export async function downloadQr(share: ShareInfo, format: QrFormat, size = 1024): Promise<void> {
  const path = format === 'png' ? share.qr_png_path : share.qr_svg_path;
  const blob = await fetchBlob(withQuery(path, { size, download: true }));
  saveBlob(blob, `feedbackhub-${share.slug}-qr.${format}`);
}
