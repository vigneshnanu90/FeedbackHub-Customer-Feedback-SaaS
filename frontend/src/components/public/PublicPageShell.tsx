import type { ReactNode } from 'react';
import { Anchor, Card, Container, Group, Stack, Text } from '@mantine/core';
import { IconMessageCircle2 } from '@tabler/icons-react';
import classes from './PublicPageShell.module.css';

export interface PublicPageShellProps {
  children: ReactNode;
  /** Wrap children in the centered white card (default true). */
  withCard?: boolean;
}

/** Respondent-facing layout: soft gradient background, centered card (max 640px), branded footer. */
export function PublicPageShell({ children, withCard = true }: PublicPageShellProps) {
  return (
    <main className={classes.root}>
      <Container size={640} px={0}>
        <Stack gap="lg">
          {withCard ? (
            <Card shadow="md" radius="lg" padding="xl" className={classes.card}>
              {children}
            </Card>
          ) : (
            children
          )}
          <Group justify="center" gap={6} pb="md">
            <IconMessageCircle2 size={14} color="var(--mantine-color-indigo-5)" aria-hidden />
            <Text size="xs" c="dimmed">
              Powered by{' '}
              <Anchor href="/" size="xs" fw={600} c="indigo">
                FeedbackHub
              </Anchor>
            </Text>
          </Group>
        </Stack>
      </Container>
    </main>
  );
}

export default PublicPageShell;
