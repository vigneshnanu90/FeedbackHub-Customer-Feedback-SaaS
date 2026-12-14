import { Card, Group, SimpleGrid, Skeleton, Text, ThemeIcon } from '@mantine/core';
import { IconGauge, IconMessageDots, IconMoodHappy, IconStar, type Icon } from '@tabler/icons-react';
import { formatNumber, formatPercent } from '../../lib/format';
import type { AnalyticsOverview } from '../../types';

export interface QuickStatsProps {
  /** All-time response count (from the responses list total). */
  totalResponses: number | undefined;
  /** Last-30-days KPIs for this form; undefined while loading or unavailable. */
  stats: AnalyticsOverview | undefined;
  loading?: boolean;
}

interface StatItem {
  label: string;
  value: string;
  hint: string;
  icon: Icon;
  color: string;
}

export function QuickStats({ totalResponses, stats, loading = false }: QuickStatsProps) {
  const items: StatItem[] = [
    {
      label: 'Responses',
      value: formatNumber(totalResponses),
      hint: 'All time',
      icon: IconMessageDots,
      color: 'indigo',
    },
    {
      label: 'Avg rating',
      value: stats?.avg_rating !== null && stats?.avg_rating !== undefined ? `${stats.avg_rating.toFixed(2)} / 5` : '—',
      hint: 'Last 30 days',
      icon: IconStar,
      color: 'yellow',
    },
    {
      label: 'NPS',
      value: stats?.nps !== null && stats?.nps !== undefined ? `${stats.nps > 0 ? '+' : ''}${stats.nps}` : '—',
      hint: 'Last 30 days',
      icon: IconGauge,
      color: 'grape',
    },
    {
      label: 'Positive',
      value: stats && stats.analyzed_count > 0 ? formatPercent(stats.positive_pct) : '—',
      hint: stats ? `${formatNumber(stats.analyzed_count)} analyzed · 30 days` : 'Last 30 days',
      icon: IconMoodHappy,
      color: 'teal',
    },
  ];

  return (
    <SimpleGrid cols={{ base: 2, md: 4 }} spacing="md">
      {items.map((item) => {
        const ItemIcon = item.icon;
        return (
          <Card key={item.label} padding="md">
            <Group justify="space-between" align="flex-start" wrap="nowrap">
              <Text size="xs" c="dimmed" tt="uppercase" fw={700}>
                {item.label}
              </Text>
              <ThemeIcon variant="light" color={item.color} radius="md" size="md">
                <ItemIcon size={16} />
              </ThemeIcon>
            </Group>
            {loading ? (
              <Skeleton h={28} w="60%" mt={4} />
            ) : (
              <Text fz={24} fw={700} mt={4}>
                {item.value}
              </Text>
            )}
            <Text size="xs" c="dimmed">
              {item.hint}
            </Text>
          </Card>
        );
      })}
    </SimpleGrid>
  );
}

export default QuickStats;
