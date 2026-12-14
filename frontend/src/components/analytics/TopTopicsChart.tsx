import { BarChart } from '@mantine/charts';
import type { TopicsResponse } from '../../types';
import { ChartCard } from './ChartCard';
import { ChartEmpty } from './ChartEmpty';

export interface TopTopicsChartProps {
  topics: TopicsResponse | undefined;
  loading?: boolean;
}

/** Horizontal stacked bars: top topics split by sentiment. */
export function TopTopicsChart({ topics, loading = false }: TopTopicsChartProps) {
  const items = topics?.items ?? [];
  const height = Math.max(200, items.length * 34 + 60);
  return (
    <ChartCard
      title="Top topics"
      description="What customers talk about, by sentiment"
      loading={loading && !topics}
      height={280}
    >
      {items.length > 0 ? (
        <BarChart
          h={height}
          data={items}
          dataKey="topic"
          type="stacked"
          orientation="vertical"
          series={[
            { name: 'positive', label: 'Positive', color: 'teal.6' },
            { name: 'neutral', label: 'Neutral', color: 'gray.5' },
            { name: 'negative', label: 'Negative', color: 'red.6' },
          ]}
          yAxisProps={{ width: 110 }}
          xAxisProps={{ allowDecimals: false }}
          gridAxis="x"
          withLegend
          legendProps={{ verticalAlign: 'top', height: 36 }}
          maxBarWidth={22}
          aria-label="Top topics chart"
        />
      ) : (
        <ChartEmpty height={240} message="Topics appear once responses are analyzed" />
      )}
    </ChartCard>
  );
}

export default TopTopicsChart;
