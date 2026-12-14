import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { Route } from 'react-router-dom';
import { ProtectedRoute } from '../components/auth/ProtectedRoute';
import api, { clearStoredTokens, setStoredTokens } from '../services/api';
import type { UserOut } from '../types';
import { LocationProbe, axiosError, networkError, renderWithProviders } from './utils';

const USER: UserOut = {
  id: 1,
  email: 'jane@example.com',
  full_name: 'Jane',
  company_name: null,
  is_active: true,
  is_verified: false,
  is_admin: false,
  oauth_provider: null,
  created_at: '2026-01-01T00:00:00Z',
};

function renderProtected() {
  return renderWithProviders(
    <ProtectedRoute>
      <div>Secret dashboard</div>
    </ProtectedRoute>,
    {
      route: '/dashboard',
      path: '/dashboard',
      withAuth: true,
      routes: <Route path="/login" element={<LocationProbe />} />,
    },
  );
}

describe('ProtectedRoute', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearStoredTokens();
  });

  it('redirects anonymous visitors to /login', async () => {
    const get = vi.spyOn(api, 'get');
    renderProtected();
    expect(await screen.findByTestId('location')).toHaveTextContent('/login');
    expect(screen.queryByText('Secret dashboard')).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('renders children once the stored session is restored', async () => {
    setStoredTokens('access', 'refresh');
    const get = vi.spyOn(api, 'get').mockResolvedValue({ data: USER });
    renderProtected();
    expect(screen.getByText('Checking your session…')).toBeInTheDocument();
    expect(await screen.findByText('Secret dashboard')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/auth/me');
  });

  it('redirects to /login and clears tokens when the stored session is invalid', async () => {
    setStoredTokens('stale', 'stale');
    vi.spyOn(api, 'get').mockRejectedValue(axiosError(401, { detail: 'Not authenticated' }));
    renderProtected();
    expect(await screen.findByTestId('location')).toHaveTextContent('/login');
    expect(localStorage.getItem('access_token')).toBeNull();
  });

  it('keeps tokens and offers a retry when /auth/me fails for a non-401 reason', async () => {
    setStoredTokens('access', 'refresh');
    const get = vi
      .spyOn(api, 'get')
      .mockRejectedValueOnce(networkError())
      .mockResolvedValueOnce({ data: USER });
    renderProtected();
    expect(await screen.findByText("Can't reach FeedbackHub")).toBeInTheDocument();
    expect(localStorage.getItem('access_token')).toBe('access');
    expect(localStorage.getItem('refresh_token')).toBe('refresh');
    expect(screen.queryByTestId('location')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Secret dashboard')).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('keeps tokens on a 500 from /auth/me', async () => {
    setStoredTokens('access', 'refresh');
    vi.spyOn(api, 'get').mockRejectedValue(axiosError(500, { detail: 'boom' }));
    renderProtected();
    expect(await screen.findByText("Can't reach FeedbackHub")).toBeInTheDocument();
    expect(localStorage.getItem('access_token')).toBe('access');
  });
});
