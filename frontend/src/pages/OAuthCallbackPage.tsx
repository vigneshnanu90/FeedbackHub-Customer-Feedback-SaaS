import { useEffect, useRef, useState } from 'react';
import { Loader, Stack, Text } from '@mantine/core';
import { useNavigate } from 'react-router-dom';
import { AuthShell } from '../components/auth/AuthShell';
import { useAuth } from '../context/AuthContext';
import { parseOAuthHash } from '../services/authService';

export default function OAuthCallbackPage() {
  const { setTokens } = useAuth();
  const navigate = useNavigate();
  // Read the hash once, before we clear it from the address bar.
  const [tokens] = useState(() => parseOAuthHash(window.location.hash));
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    // Never leave tokens in the URL / browser history.
    if (window.location.hash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }

    if (!tokens) {
      navigate('/login?error=oauth_failed', { replace: true });
      return;
    }

    setTokens(tokens.accessToken, tokens.refreshToken)
      .then(() => navigate('/dashboard', { replace: true }))
      .catch(() => navigate('/login?error=oauth_failed', { replace: true }));
  }, [navigate, setTokens, tokens]);

  return (
    <AuthShell title="Signing you in" subtitle="Hang tight while we finish connecting your Google account.">
      <Stack align="center" gap="sm" py="md" role="status" aria-live="polite">
        <Loader type="dots" size="lg" />
        <Text size="sm" c="dimmed">
          Completing sign-in…
        </Text>
      </Stack>
    </AuthShell>
  );
}
