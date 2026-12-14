import type { Location } from 'react-router-dom';

function isLocationLike(value: unknown): value is Pick<Location, 'pathname' | 'search' | 'hash'> {
  return typeof value === 'object' && value !== null && 'pathname' in value && typeof value.pathname === 'string';
}

/** Where to go after sign-in: `location.state.from` (set by ProtectedRoute) or /dashboard. */
export function getRedirectTarget(state: unknown): string {
  if (typeof state === 'object' && state !== null && 'from' in state) {
    const from: unknown = state.from;
    if (isLocationLike(from) && from.pathname.startsWith('/') && !from.pathname.startsWith('/login')) {
      return `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`;
    }
  }
  return '/dashboard';
}
