import { useState } from 'react';
import { Alert, Button, Group, PasswordInput, Stack, TextInput } from '@mantine/core';
import { isEmail, useForm } from '@mantine/form';
import { IconAlertCircle, IconAt, IconBuilding, IconLock, IconUser } from '@tabler/icons-react';
import { useAuth } from '../../context/AuthContext';
import { getErrorMessage } from '../../services/api';

export interface RegisterFormProps {
  onSuccess: () => void;
}

interface RegisterValues {
  full_name: string;
  company_name: string;
  email: string;
  password: string;
  confirm_password: string;
}

export function RegisterForm({ onSuccess }: RegisterFormProps) {
  const { register } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const form = useForm<RegisterValues>({
    initialValues: { full_name: '', company_name: '', email: '', password: '', confirm_password: '' },
    validate: {
      full_name: (value) => (value.trim().length > 120 ? 'Name must be at most 120 characters' : null),
      company_name: (value) => (value.trim().length > 120 ? 'Company must be at most 120 characters' : null),
      email: isEmail('Enter a valid email address'),
      password: (value) => {
        if (value.length < 8) return 'Password must be at least 8 characters';
        if (value.length > 128) return 'Password must be at most 128 characters';
        return null;
      },
      confirm_password: (value, values) => (value === values.password ? null : 'Passwords do not match'),
    },
  });

  const handleSubmit = async (values: RegisterValues) => {
    setError(null);
    setSubmitting(true);
    try {
      await register({
        email: values.email.trim(),
        password: values.password,
        full_name: values.full_name.trim() || null,
        company_name: values.company_name.trim() || null,
      });
      onSuccess();
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Could not create your account'));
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
        <Group grow align="flex-start" gap="sm" wrap="wrap">
          <TextInput
            label="Full name"
            placeholder="Jane Doe"
            autoComplete="name"
            leftSection={<IconUser size={16} />}
            miw={160}
            {...form.getInputProps('full_name')}
          />
          <TextInput
            label="Company"
            placeholder="Acme Inc."
            autoComplete="organization"
            leftSection={<IconBuilding size={16} />}
            miw={160}
            {...form.getInputProps('company_name')}
          />
        </Group>
        <TextInput
          label="Work email"
          placeholder="you@company.com"
          type="email"
          autoComplete="email"
          required
          leftSection={<IconAt size={16} />}
          {...form.getInputProps('email')}
        />
        <PasswordInput
          label="Password"
          description="At least 8 characters"
          placeholder="Create a password"
          autoComplete="new-password"
          required
          leftSection={<IconLock size={16} />}
          {...form.getInputProps('password')}
        />
        <PasswordInput
          label="Confirm password"
          placeholder="Repeat your password"
          autoComplete="new-password"
          required
          leftSection={<IconLock size={16} />}
          {...form.getInputProps('confirm_password')}
        />
        <Button type="submit" size="md" variant="gradient" fullWidth loading={submitting}>
          Create account
        </Button>
      </Stack>
    </form>
  );
}

export default RegisterForm;
