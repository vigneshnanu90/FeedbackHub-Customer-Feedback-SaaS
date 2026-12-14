import { DonutChart } from '@mantine/charts';
import { ColorSwatch, Group, Stack, Text } from '@mantine/core';
import { SENTIMENT_COLORS, SENTIMENT_LABELS } from '../../lib/constants';
import { formatNumber } from '../../lib/format';
import type { SentimentCounts, SentimentLabel } from '../../types';
import { ChartCard } from './ChartCard';
import { ChartEmpty } from './ChartEmpty';

export interface SentimentDonutProps {
  counts: SentimentCounts | undefined;
  loading?: boolean;
}

const LABELS: SentimentLabel[] = ['positive', 'neutral', 'negative'];

function chartColor(label: SentimentLabel): string {
  return `${SENTIMENT_COLORS[label]}.${label === 'neutral' ? 5 : 6}`;
}

/** Donut of positive / neutral / negative with a legend and pending/failed/skipped note. */
export function SentimentDonut({ counts, loading = false }: SentimentDonutProps) {
  const analyzed = counts ? counts.positive + counts.neutral + counts.negative : 0;
  const data = LABELS.map((label) => ({
    name: SENTIMENT_LABELS[label],
    value: counts?.[label] ?? 0,
    color: chartColor(label),
  }));

  const notes = counts
    ? [
        counts.pending > 0 ? `${counts.pending} analyzing` : null,
        counts.failed > 0 ? `${counts.failed} failed` : null,
        counts.skipped > 0 ? `${counts.skipped} not analyzed` : null,
      ].filter(Boolean)
    : [];

  return (
    <ChartCard title="Sentiment" description="AI-analyzed responses" loading={loading && !counts} height={240}>
      {analyzed > 0 ? (
        <Stack gap="md" align="center">
          <DonutChart
            data={data}
            size={180}
            thickness={26}
            paddingAngle={2}
            chartLabel={formatNumber(analyzed)}
            withTooltip
            tooltipDataSource="segment"
            aria-label="Sentiment distribution"
          />
          <Group gap="md" justify="center">
            {LABELS.map((label) => {
              const value = counts?.[label] ?? 0;
              return (
                <Group key={label} gap={6} wrap="nowrap">
                  <ColorSwatch color={`var(--mantine-color-${SENTIMENT_COLORS[label]}-${label === 'neutral' ? 5 : 6})`} size={12} />
                  <Text size="sm">
                    {SENTIMENT_LABELS[label]}{' '}
                    <Text span c="dimmed" size="sm">
                      {formatNumber(value)} ({Math.round((value / analyzed) * 100)}%)
                    </Text>
                  </Text>
                </Group>
              );
            })}
          </Group>
          {notes.length > 0 ? (
            <Text size="xs" c="dimmed" ta="center">
              Plus {notes.join(' · ')}
            </Text>
          ) : null}
        </Stack>
      ) : (
        <ChartEmpty
          height={240}
          message={
            counts && counts.pending > 0
              ? `${counts.pending} response${counts.pending === 1 ? ' is' : 's are'} being analyzed…`
              : 'No analyzed responses yet'
          }
        />
      )}
    </ChartCard>
  );
}

export default SentimentDonut;
