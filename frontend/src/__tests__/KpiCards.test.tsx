import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { KpiCards } from '../components/analytics/KpiCards';
import type { AnalyticsOverview } from '../types';
import { renderWithMantine } from './utils';

const OVERVIEW: AnalyticsOverview = {
  total_responses: 1234,
  avg_rating: 4.26,
  nps: 40,
  positive_pct: 66.7,
  neutral_pct: 20,
  negative_pct: 13.3,
  analyzed_count: 30,
  date_from: '2026-01-01',
  date_to: '2026-01-30',
};

describe('KpiCards', () => {
  it('renders the four KPI values', () => {
    renderWithMantine(<KpiCards overview={OVERVIEW} />);
    expect(screen.getByText('Total responses')).toBeInTheDocument();
    expect(screen.getByText(new Intl.NumberFormat().format(1234))).toBeInTheDocument();
    expect(screen.getByText('4.3')).toBeInTheDocument();
    expect(screen.getByText('+40')).toBeInTheDocument();
    expect(screen.getByText('Good — more promoters than detractors')).toBeInTheDocument();
    expect(screen.getByText('67%')).toBeInTheDocument();
    expect(screen.getByText('Of 30 analyzed responses')).toBeInTheDocument();
  });

  it('renders placeholders when there is no data', () => {
    renderWithMantine(
      <KpiCards overview={{ ...OVERVIEW, total_responses: 0, avg_rating: null, nps: null, analyzed_count: 0 }} />,
    );
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(3);
    expect(screen.getByText('No NPS answers yet')).toBeInTheDocument();
    expect(screen.getByText('No analyzed responses yet')).toBeInTheDocument();
  });

  it('formats negative and excellent NPS', () => {
    const { unmount } = renderWithMantine(<KpiCards overview={{ ...OVERVIEW, nps: -25 }} />);
    expect(screen.getByText('-25')).toBeInTheDocument();
    expect(screen.getByText('More detractors than promoters')).toBeInTheDocument();
    unmount();
    renderWithMantine(<KpiCards overview={{ ...OVERVIEW, nps: 72 }} />);
    expect(screen.getByText('+72')).toBeInTheDocument();
    expect(screen.getByText(/Excellent/)).toBeInTheDocument();
  });

  it('shows skeletons instead of values while loading', () => {
    renderWithMantine(<KpiCards overview={undefined} loading />);
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    expect(screen.getByText('Avg rating')).toBeInTheDocument();
  });
});
