import { api } from './api';
import type { PublicForm, ResponseSource, SubmitResponseIn, SubmitResponseOut } from '../types';

/** GET /public/forms/{slug} — no auth. 404 unknown, 410 closed. */
export async function getPublicForm(slug: string): Promise<PublicForm> {
  const { data } = await api.get<PublicForm>(`/public/forms/${encodeURIComponent(slug)}`);
  return data;
}

/** POST /public/forms/{slug}/responses — `src=qr` marks the response as coming from a QR scan. */
export async function submitPublicResponse(
  slug: string,
  body: SubmitResponseIn,
  source?: ResponseSource,
): Promise<SubmitResponseOut> {
  const { data } = await api.post<SubmitResponseOut>(`/public/forms/${encodeURIComponent(slug)}/responses`, body, {
    params: source === 'qr' ? { src: 'qr' } : undefined,
  });
  return data;
}
