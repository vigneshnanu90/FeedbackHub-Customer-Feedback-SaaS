import axios, { AxiosError, type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';
import type { ApiErrorBody, TokenPair, ValidationErrorItem } from '../types';

export const ACCESS_TOKEN_KEY = 'access_token';
export const REFRESH_TOKEN_KEY = 'refresh_token';

/** API server origin (no trailing slash), e.g. http://localhost:8000. */
export const API_URL: string = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '');

/** Base URL for all versioned endpoints. */
export const API_BASE_URL = `${API_URL}/api/v1`;

// ---------------------------------------------------------------------------
// Token storage helpers
// ---------------------------------------------------------------------------

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function setStoredTokens(accessToken: string, refreshToken: string): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
}

export function clearStoredTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

// ---------------------------------------------------------------------------
// Axios instance
// ---------------------------------------------------------------------------

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccessToken();
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  return config;
});

/** Endpoints whose 401 means "bad credentials", not "expired access token". */
const AUTH_ENDPOINTS = ['/auth/login', '/auth/register', '/auth/refresh'];

function isAuthEndpoint(url: string | undefined): boolean {
  if (!url) return false;
  return AUTH_ENDPOINTS.some((endpoint) => url.includes(endpoint));
}

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

/** Single in-flight refresh shared by every request that hits a 401 concurrently. */
let refreshPromise: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    throw new Error('No refresh token');
  }
  // Plain axios (not `api`) so this call never goes through the 401 interceptor.
  const { data } = await axios.post<TokenPair>(`${API_BASE_URL}/auth/refresh`, {
    refresh_token: refreshToken,
  });
  setStoredTokens(data.access_token, data.refresh_token);
  return data.access_token;
}

function getSharedRefresh(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = refreshAccessToken().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

function redirectToLogin(): void {
  clearStoredTokens();
  if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
    window.location.assign('/login');
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (!axios.isAxiosError(error) || !error.config) {
      return Promise.reject(error);
    }
    const original = error.config as RetriableRequestConfig;
    const status = error.response?.status;

    if (status !== 401 || original._retry || isAuthEndpoint(original.url)) {
      return Promise.reject(error);
    }

    // No session at all: nothing to refresh.
    if (!getRefreshToken()) {
      redirectToLogin();
      return Promise.reject(error);
    }

    original._retry = true;
    try {
      const newAccessToken = await getSharedRefresh();
      original.headers.set('Authorization', `Bearer ${newAccessToken}`);
      return api(original);
    } catch (refreshError: unknown) {
      redirectToLogin();
      return Promise.reject(refreshError);
    }
  },
);

// ---------------------------------------------------------------------------
// Error helpers
// ---------------------------------------------------------------------------

function isValidationErrorItem(value: unknown): value is ValidationErrorItem {
  return typeof value === 'object' && value !== null && 'msg' in value && typeof value.msg === 'string';
}

function formatValidationItem(item: ValidationErrorItem): string {
  // Drop the leading "body"/"query" location segment for readability.
  const loc = Array.isArray(item.loc) ? item.loc.filter((part) => part !== 'body' && part !== 'query') : [];
  const msg = item.msg.replace(/^Value error, /, '');
  return loc.length > 0 ? `${loc.join('.')}: ${msg}` : msg;
}

/** Turn any thrown value (usually an AxiosError) into a human-readable message. */
export function getErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (axios.isAxiosError(err)) {
    const axiosErr = err as AxiosError<Partial<ApiErrorBody>>;
    const detail = axiosErr.response?.data?.detail;
    if (typeof detail === 'string' && detail.trim()) {
      return detail;
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const messages = detail.filter(isValidationErrorItem).map(formatValidationItem);
      if (messages.length > 0) return messages.join('; ');
    }
    if (!axiosErr.response) {
      return 'Unable to reach the server. Check your connection and try again.';
    }
    if (axiosErr.response.status === 429) {
      return 'Too many requests. Please wait a moment and try again.';
    }
    if (axiosErr.response.status >= 500) {
      return 'The server encountered an error. Please try again later.';
    }
    return axiosErr.message || fallback;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err === 'string' && err) {
    return err;
  }
  return fallback;
}

/** HTTP status of an API error, or null. */
export function getErrorStatus(err: unknown): number | null {
  return axios.isAxiosError(err) ? (err.response?.status ?? null) : null;
}

/**
 * Fetch an auth-protected binary resource by an API-relative path such as
 * `/api/v1/forms/3/qr?format=png` (as returned in ShareInfo) or a path relative to /api/v1.
 */
export async function fetchBlob(path: string, config?: AxiosRequestConfig): Promise<Blob> {
  const url = path.startsWith('/api/v1') ? `${API_URL}${path}` : path;
  const { data } = await api.get<Blob>(url, { ...config, responseType: 'blob' });
  return data;
}

export default api;
