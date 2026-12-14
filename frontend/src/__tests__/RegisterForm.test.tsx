import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RegisterForm } from '../components/auth/RegisterForm';
import { axiosError, renderWithMantine } from './utils';

const register = vi.fn();

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ register }),
}));

async function fill(email: string, password: string, confirm: string) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText(/work email/i), email);
  await user.type(screen.getByLabelText(/^password/i), password);
  await user.type(screen.getByLabelText(/confirm password/i), confirm);
  await user.click(screen.getByRole('button', { name: /create account/i }));
  return user;
}

describe('RegisterForm', () => {
  beforeEach(() => {
    register.mockReset();
  });

  it('rejects mismatched passwords', async () => {
    renderWithMantine(<RegisterForm onSuccess={vi.fn()} />);
    await fill('jane@example.com', 'password123', 'password124');
    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('rejects short passwords and invalid emails', async () => {
    renderWithMantine(<RegisterForm onSuccess={vi.fn()} />);
    await fill('nope', 'short', 'short');
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('registers with optional fields null when blank', async () => {
    register.mockResolvedValue({ id: 1 });
    const onSuccess = vi.fn();
    renderWithMantine(<RegisterForm onSuccess={onSuccess} />);
    await fill('jane@example.com', 'password123', 'password123');
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(register).toHaveBeenCalledWith({
      email: 'jane@example.com',
      password: 'password123',
      full_name: null,
      company_name: null,
    });
  });

  it('shows a conflict error from the API', async () => {
    register.mockRejectedValue(axiosError(409, { detail: 'An account with this email already exists' }));
    renderWithMantine(<RegisterForm onSuccess={vi.fn()} />);
    await fill('jane@example.com', 'password123', 'password123');
    expect(await screen.findByRole('alert')).toHaveTextContent('An account with this email already exists');
  });
});
