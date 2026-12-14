import { api, API_BASE_URL } from './api';
import type { ProfileUpdate, UserOut } from '../types';

/**
 * Auth endpoints not already covered by AuthContext (login/register/logout/refresh live there).
 */

/** Full-page URL that starts the Google OAuth flow (backend redirects to Google). */
export const GOOGLE_AUTH_URL = `${API_BASE_URL}/auth/google`;

/** Error codes the backend appends to `/login?error=...` after a failed OAuth round-trip. */
export const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  oauth_state: 'Your Google sign-in session expired or could not be verified. Please try again.',
  oauth_failed: 'Google sign-in failed. Please try again or use your email and password.',
};

/** GET /auth/me */
export async function getMe(): Promise<UserOut> {
  const { data } = await api.get<UserOut>('/auth/me');
  return data;
}

/** PUT /auth/me — update the editable profile fields. */
export async function updateProfile(payload: ProfileUpdate): Promise<UserOut> {
  const { data } = await api.put<UserOut>('/auth/me', payload);
  return data;
}

/** Parse `#access_token=..&refresh_token=..` from the OAuth callback URL hash. */
export function parseOAuthHash(hash: string): { accessToken: string; refreshToken: string } | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (!accessToken || !refreshToken) return null;
  return { accessToken, refreshToken };
}
