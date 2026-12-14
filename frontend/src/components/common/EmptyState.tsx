import type { ReactNode } from 'react';
import { Paper, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { IconInbox, type Icon } from '@tabler/icons-react';

export interface EmptyStateProps {
  /** Tabler icon component (defaults to an inbox). */
  icon?: Icon;
  title: ReactNode;
  description?: ReactNode;
  /** Call-to-action, e.g. a Button. */
  action?: ReactNode;
  /** Render without the bordered Paper wrapper. */
  bare?: boolean;
}

export function EmptyState({ icon: IconComponent = IconInbox, title, description, action, bare = false }: EmptyStateProps) {
  const content = (
    <Stack align="center" gap="sm" py="xl" px="md" ta="center">
      <ThemeIcon size={56} radius="xl" variant="light" color="indigo">
        <IconComponent size={28} stroke={1.5} />
      </ThemeIcon>
      <Title order={4}>{title}</Title>
      {description ? (
        <Text c="dimmed" size="sm" maw={420}>
          {description}
        </Text>
      ) : null}
      {action}
    </Stack>
  );
  if (bare) return content;
  return (
    <Paper withBorder radius="md" p="lg">
      {content}
    </Paper>
  );
}

export default EmptyState;
