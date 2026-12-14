import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginForm } from '../components/auth/LoginForm';
import { axiosError, renderWithMantine } from './utils';

const login = vi.fn();

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ login }),
}));

describe('LoginForm', () => {
  beforeEach(() => {
    login.mockReset();
  });

  it('validates email and password before calling login', async () => {
    const user = userEvent.setup();
    const onSuccess = vi.fn();
    renderWithMantine(<LoginForm onSuccess={onSuccess} />);

    await user.type(screen.getByLabelText(/email/i), 'not-an-email');
    await user.type(screen.getByLabelText(/^password/i, { selector: 'input' }), 'short');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('calls login with a trimmed email and reports success', async () => {
    login.mockResolvedValue({ id: 1 });
    const user = userEvent.setup();
    const onSuccess = vi.fn();
    renderWithMantine(<LoginForm onSuccess={onSuccess} />);

    await user.type(screen.getByLabelText(/email/i), 'jane@example.com ');
    await user.type(screen.getByLabelText(/^password/i, { selector: 'input' }), 'password123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(login).toHaveBeenCalledWith('jane@example.com', 'password123');
  });

  it('shows the API error when login fails', async () => {
    login.mockRejectedValue(axiosError(401, { detail: 'Invalid email or password' }));
    const user = userEvent.setup();
    const onSuccess = vi.fn();
    renderWithMantine(<LoginForm onSuccess={onSuccess} />);

    await user.type(screen.getByLabelText(/email/i), 'jane@example.com');
    await user.type(screen.getByLabelText(/^password/i, { selector: 'input' }), 'password123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
