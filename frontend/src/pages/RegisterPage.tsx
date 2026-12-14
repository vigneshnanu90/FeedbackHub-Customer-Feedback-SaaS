import { Anchor, Divider, Stack, Text } from '@mantine/core';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthShell } from '../components/auth/AuthShell';
import { getRedirectTarget } from '../components/auth/authRedirect';
import { GoogleButton } from '../components/auth/GoogleButton';
import { RegisterForm } from '../components/auth/RegisterForm';
import { LoadingState } from '../components/common/LoadingState';
import { useAuth } from '../context/AuthContext';

export default function RegisterPage() {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const redirectTo = getRedirectTarget(location.state);

  if (isLoading) return <LoadingState fullScreen />;
  if (user) return <Navigate to={redirectTo} replace />;

  return (
    <AuthShell
      title="Create your account"
      subtitle="Start collecting AI-scored customer feedback in minutes."
      footer={
        <>
          Already have an account?{' '}
          <Anchor component={Link} to="/login" state={location.state} fw={600}>
            Sign in
          </Anchor>
        </>
      }
    >
      <Stack gap="md">
        <GoogleButton label="Sign up with Google" />
        <Divider label="or use your email" labelPosition="center" />
        <RegisterForm onSuccess={() => navigate(redirectTo, { replace: true })} />
        <Text size="xs" c="dimmed" ta="center">
          Free to start. No credit card required.
        </Text>
      </Stack>
    </AuthShell>
  );
}
