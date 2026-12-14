import type { ReactNode } from 'react';
import { Button, Center, Container, Stack } from '@mantine/core';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { ErrorState } from '../common/ErrorState';
import { LoadingState } from '../common/LoadingState';

export interface ProtectedRouteProps {
  /** Rendered when authenticated; defaults to <Outlet/> for use as a layout route. */
  children?: ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, isLoading, sessionError, retrySession } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <LoadingState fullScreen message="Checking your session…" />;
  }
  if (!user && sessionError) {
    // Tokens are still stored but the server could not be reached: offer a retry instead of
    // silently sending the user to the login page.
    return (
      <Center mih="100vh" p="md">
        <Container size="xs" w="100%">
          <Stack>
            <ErrorState
              title="Can't reach FeedbackHub"
              message="We couldn't restore your session because the server is not responding. Check your connection and try again."
              onRetry={() => void retrySession()}
            />
            <Button component={Link} to="/login" variant="subtle">
              Go to sign in
            </Button>
          </Stack>
        </Container>
      </Center>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <>{children ?? <Outlet />}</>;
}

export default ProtectedRoute;
