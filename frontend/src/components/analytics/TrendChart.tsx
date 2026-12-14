import dayjs from 'dayjs';
import { AreaChart } from '@mantine/charts';
import type { TrendsResponse } from '../../types';
import { ChartCard } from './ChartCard';
import { ChartEmpty } from './ChartEmpty';

export interface TrendChartProps {
  trends: TrendsResponse | undefined;
  loading?: boolean;
}

/** Responses per day/week (left axis) and average sentiment score (right axis, -1..1). */
export function TrendChart({ trends, loading = false }: TrendChartProps) {
  const points = trends?.points ?? [];
  const data = points.map((point) => ({
    label: trends?.interval === 'week' ? `Wk ${dayjs(point.date).format('MMM D')}` : dayjs(point.date).format('MMM D'),
    responses: point.responses,
    avg_score: point.avg_score === null ? null : Math.round(point.avg_score * 100) / 100,
  }));
  const hasData = points.some((point) => point.responses > 0);

  return (
    <ChartCard
      title="Response trend"
      description={`Responses and average sentiment per ${trends?.interval === 'week' ? 'week' : 'day'}`}
      loading={loading && !trends}
      height={280}
    >
      {hasData ? (
        <AreaChart
          h={280}
          data={data}
          dataKey="label"
          series={[
            { name: 'responses', label: 'Responses', color: 'indigo.6' },
            { name: 'avg_score', label: 'Avg sentiment', color: 'teal.6', yAxisId: 'right' },
          ]}
          withRightYAxis
          rightYAxisProps={{ domain: [-1, 1] }}
          yAxisProps={{ allowDecimals: false }}
          curveType="monotone"
          connectNulls
          withLegend
          legendProps={{ verticalAlign: 'top', height: 36 }}
          gridAxis="y"
          withDots={data.length <= 31}
          fillOpacity={0.25}
          aria-label="Response trend chart"
        />
      ) : (
        <ChartEmpty height={280} message="No responses in this period yet" />
      )}
    </ChartCard>
  );
}

export default TrendChart;
