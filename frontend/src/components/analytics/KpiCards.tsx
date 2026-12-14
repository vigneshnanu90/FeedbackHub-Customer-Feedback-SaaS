import type { ReactNode } from 'react';
import { Card, Group, SimpleGrid, Skeleton, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconGauge, IconMessages, IconMoodHappy, IconStar, type Icon } from '@tabler/icons-react';
import { formatNumber, formatPercent } from '../../lib/format';
import type { AnalyticsOverview } from '../../types';

export interface KpiCardsProps {
  overview: AnalyticsOverview | undefined;
  loading?: boolean;
}

interface KpiCardProps {
  label: string;
  value: ReactNode;
  hint: ReactNode;
  icon: Icon;
  gradient: { from: string; to: string };
  valueColor?: string;
  loading: boolean;
}

function KpiCard({ label, value, hint, icon: KpiIcon, gradient, valueColor, loading }: KpiCardProps) {
  return (
    <Card padding="lg">
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <Stack gap={4} miw={0}>
          <Text size="xs" tt="uppercase" fw={700} c="dimmed">
            {label}
          </Text>
          {loading ? (
            <Skeleton h={34} w={90} />
          ) : (
            <Text fz={30} fw={800} lh={1.1} c={valueColor}>
              {value}
            </Text>
          )}
          <Text size="xs" c="dimmed">
            {hint}
          </Text>
        </Stack>
        <ThemeIcon size={46} radius="md" variant="gradient" gradient={{ ...gradient, deg: 135 }}>
          <KpiIcon size={24} stroke={1.6} />
        </ThemeIcon>
      </Group>
    </Card>
  );
}

function npsColor(nps: number): string {
  if (nps >= 50) return 'teal.7';
  if (nps >= 0) return 'yellow.8';
  return 'red.7';
}

function npsHint(nps: number | null): string {
  if (nps === null) return 'No NPS answers yet';
  if (nps >= 50) return 'Excellent — strong promoter base';
  if (nps >= 0) return 'Good — more promoters than detractors';
  return 'More detractors than promoters';
}

/** Four KPI tiles: total responses, average rating, NPS, % positive. */
export function KpiCards({ overview, loading = false }: KpiCardsProps) {
  const nps = overview?.nps ?? null;
  return (
    <SimpleGrid cols={{ base: 1, xs: 2, lg: 4 }} spacing="md" mb="lg">
      <KpiCard
        label="Total responses"
        value={formatNumber(overview?.total_responses ?? 0)}
        hint="In the selected period"
        icon={IconMessages}
        gradient={{ from: 'indigo', to: 'violet' }}
        loading={loading}
      />
      <KpiCard
        label="Avg rating"
        value={
          overview?.avg_rating !== null && overview?.avg_rating !== undefined ? (
            <>
              {overview.avg_rating.toFixed(1)}
              <Text span fz="md" c="dimmed" fw={600}>
                {' '}
                / 5
              </Text>
            </>
          ) : (
            '—'
          )
        }
        hint="Normalized to a 5-star scale"
        icon={IconStar}
        gradient={{ from: 'yellow', to: 'orange' }}
        loading={loading}
      />
      <KpiCard
        label="NPS"
        value={nps === null ? '—' : nps > 0 ? `+${nps}` : String(nps)}
        valueColor={nps === null ? undefined : npsColor(nps)}
        hint={npsHint(nps)}
        icon={IconGauge}
        gradient={{ from: 'grape', to: 'pink' }}
        loading={loading}
      />
      <KpiCard
        label="Positive"
        value={overview && overview.analyzed_count > 0 ? formatPercent(overview.positive_pct, { decimals: 0 }) : '—'}
        hint={
          overview && overview.analyzed_count > 0
            ? `Of ${formatNumber(overview.analyzed_count)} analyzed responses`
            : 'No analyzed responses yet'
        }
        icon={IconMoodHappy}
        gradient={{ from: 'teal', to: 'green' }}
        loading={loading}
      />
    </SimpleGrid>
  );
}

export default KpiCards;
