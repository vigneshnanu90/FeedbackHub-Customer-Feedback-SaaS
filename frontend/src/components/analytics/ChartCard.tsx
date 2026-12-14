import type { ReactNode } from 'react';
import { Card, Group, Skeleton, Stack, Text, Title } from '@mantine/core';

export interface ChartCardProps {
  title: ReactNode;
  description?: ReactNode;
  /** Right side of the header (e.g. a legend or toggle). */
  extra?: ReactNode;
  loading?: boolean;
  /** Skeleton height while loading. */
  height?: number;
  children: ReactNode;
}

/** Card wrapper for dashboard charts with a title and loading skeleton. */
export function ChartCard({ title, description, extra, loading = false, height = 260, children }: ChartCardProps) {
  return (
    <Card padding="lg" h="100%">
      <Stack gap="md" h="100%">
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="xs">
          <Stack gap={2}>
            <Title order={4}>{title}</Title>
            {description ? (
              <Text size="xs" c="dimmed">
                {description}
              </Text>
            ) : null}
          </Stack>
          {extra}
        </Group>
        {loading ? <Skeleton h={height} radius="md" /> : children}
      </Stack>
    </Card>
  );
}

export default ChartCard;
