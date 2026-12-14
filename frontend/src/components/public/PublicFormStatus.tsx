import type { ReactNode } from 'react';
import { Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { IconLock, IconMoodEmpty, IconWifiOff, type Icon } from '@tabler/icons-react';

export type PublicFormStatusKind = 'not_found' | 'closed' | 'error';

const CONTENT: Record<PublicFormStatusKind, { icon: Icon; color: string; title: string; text: string }> = {
  not_found: {
    icon: IconMoodEmpty,
    color: 'gray',
    title: 'Form not found',
    text: 'This feedback link may be mistyped or the form may have been removed.',
  },
  closed: {
    icon: IconLock,
    color: 'orange',
    title: 'This form is closed',
    text: 'It is no longer accepting responses. Thank you for your interest!',
  },
  error: {
    icon: IconWifiOff,
    color: 'red',
    title: 'Could not load the form',
    text: 'Please check your connection and try again.',
  },
};

export interface PublicFormStatusProps {
  kind: PublicFormStatusKind;
  /** Overrides the default explanation text. */
  message?: string;
  action?: ReactNode;
}

/** Friendly full-card state for unknown / closed / failed public forms. */
export function PublicFormStatus({ kind, message, action }: PublicFormStatusProps) {
  const { icon: StatusIcon, color, title, text } = CONTENT[kind];
  return (
    <Stack align="center" ta="center" gap="sm" py="xl">
      <ThemeIcon size={72} radius="xl" variant="light" color={color}>
        <StatusIcon size={36} stroke={1.5} />
      </ThemeIcon>
      <Title order={2} size="h3">
        {title}
      </Title>
      <Text c="dimmed" maw={420}>
        {message ?? text}
      </Text>
      {action}
    </Stack>
  );
}

export default PublicFormStatus;
