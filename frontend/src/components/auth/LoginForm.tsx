import { useState } from 'react';
import { Alert, Button, PasswordInput, Stack, TextInput } from '@mantine/core';
import { isEmail, useForm } from '@mantine/form';
import { IconAlertCircle, IconAt, IconLock } from '@tabler/icons-react';
import { useAuth } from '../../context/AuthContext';
import { getErrorMessage } from '../../services/api';

export interface LoginFormProps {
  /** Called after a successful sign-in. */
  onSuccess: () => void;
}

interface LoginValues {
  email: string;
  password: string;
}

export function LoginForm({ onSuccess }: LoginFormProps) {
  const { login } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<LoginValues>({
    initialValues: { email: '', password: '' },
    validate: {
      email: isEmail('Enter a valid email address'),
      password: (value) => (value.length >= 8 ? null : 'Password must be at least 8 characters'),
    },
  });

  const handleSubmit = async (values: LoginValues) => {
    setError(null);
    setSubmitting(true);
    try {
      await login(values.email.trim(), values.password);
      onSuccess();
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Invalid email or password'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={form.onSubmit((values) => void handleSubmit(values))} noValidate>
      <Stack gap="md">
        {error ? (
          <Alert color="red" variant="light" icon={<IconAlertCircle size={18} />} role="alert">
            {error}
          </Alert>
        ) : null}
        <TextInput
          label="Email"
          placeholder="you@company.com"
          type="email"
          autoComplete="email"
          required
          leftSection={<IconAt size={16} />}
          {...form.getInputProps('email')}
        />
        <PasswordInput
          label="Password"
          placeholder="Your password"
          autoComplete="current-password"
          required
          leftSection={<IconLock size={16} />}
          {...form.getInputProps('password')}
        />
        <Button type="submit" size="md" variant="gradient" fullWidth loading={submitting}>
          Sign in
        </Button>
      </Stack>
    </form>
  );
}

export default LoginForm;
