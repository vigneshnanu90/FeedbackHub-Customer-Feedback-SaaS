import { Alert, Anchor, Divider, Stack } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthShell } from '../components/auth/AuthShell';
import { getRedirectTarget } from '../components/auth/authRedirect';
import { GoogleButton } from '../components/auth/GoogleButton';
import { LoginForm } from '../components/auth/LoginForm';
import { LoadingState } from '../components/common/LoadingState';
import { useAuth } from '../context/AuthContext';
import { OAUTH_ERROR_MESSAGES } from '../services/authService';

export default function LoginPage() {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = getRedirectTarget(location.state);
  const errorCode = searchParams.get('error');
  const oauthError = errorCode ? (OAUTH_ERROR_MESSAGES[errorCode] ?? OAUTH_ERROR_MESSAGES.oauth_failed) : null;

  if (isLoading) return <LoadingState fullScreen />;
  if (user) return <Navigate to={redirectTo} replace />;

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to see what your customers are saying."
      footer={
        <>
          Don&apos;t have an account?{' '}
          <Anchor component={Link} to="/register" state={location.state} fw={600}>
            Create one
          </Anchor>
        </>
      }
    >
      <Stack gap="md">
        {oauthError ? (
          <Alert color="orange" variant="light" icon={<IconAlertTriangle size={18} />} role="alert">
            {oauthError}
          </Alert>
        ) : null}
        <GoogleButton />
        <Divider label="or sign in with email" labelPosition="center" />
        <LoginForm onSuccess={() => navigate(redirectTo, { replace: true })} />
      </Stack>
    </AuthShell>
  );
}
