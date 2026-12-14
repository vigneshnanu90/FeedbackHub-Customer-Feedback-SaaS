import { Link, useLocation, useParams } from 'react-router-dom';
import { Button, Loader, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { IconCircleCheck, IconRefresh } from '@tabler/icons-react';
import { PublicPageShell } from '../components/public/PublicPageShell';
import classes from '../components/public/PublicPageShell.module.css';
import { usePublicForm } from '../hooks/usePublicForm';
import { DEFAULT_THANK_YOU_MESSAGE } from '../lib/constants';

interface ThankYouRouteState {
  thankYouMessage?: string;
  formTitle?: string;
}

function readState(state: unknown): ThankYouRouteState {
  if (typeof state !== 'object' || state === null) return {};
  const record = state as Record<string, unknown>;
  return {
    thankYouMessage: typeof record.thankYouMessage === 'string' ? record.thankYouMessage : undefined,
    formTitle: typeof record.formTitle === 'string' ? record.formTitle : undefined,
  };
}

export default function ThankYouPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const location = useLocation();
  const routeState = readState(location.state);
  // Only fetch the form when we arrived without router state (e.g. page refresh).
  const { data: form, isLoading } = usePublicForm(slug, { enabled: !routeState.thankYouMessage });

  const message = routeState.thankYouMessage ?? form?.thank_you_message ?? DEFAULT_THANK_YOU_MESSAGE;
  const title = routeState.formTitle ?? form?.title;

  return (
    <PublicPageShell>
      <Stack align="center" ta="center" gap="md" py="xl">
        <ThemeIcon size={84} radius="xl" variant="gradient" gradient={{ from: 'teal', to: 'indigo', deg: 135 }}>
          <IconCircleCheck size={48} stroke={1.5} />
        </ThemeIcon>
        <Title order={1} size="h2">
          Thank you!
        </Title>
        {isLoading && !routeState.thankYouMessage ? (
          <Loader size="sm" type="dots" />
        ) : (
          <Text size="lg" maw={460} className={classes.preWrap}>
            {message}
          </Text>
        )}
        {title ? (
          <Text size="sm" c="dimmed">
            Your response to “{title}” has been recorded.
          </Text>
        ) : null}
        {slug ? (
          <Button
            component={Link}
            to={`/f/${encodeURIComponent(slug)}`}
            variant="subtle"
            leftSection={<IconRefresh size={16} />}
            mt="sm"
          >
            Submit another response
          </Button>
        ) : null}
      </Stack>
    </PublicPageShell>
  );
}
