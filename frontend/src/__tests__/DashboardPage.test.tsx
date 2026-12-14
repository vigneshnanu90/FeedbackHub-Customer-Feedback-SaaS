import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import DashboardPage from '../pages/DashboardPage';
import * as analytics from '../services/analytics';
import type { AnalyticsOverview, FormSummary, Paginated } from '../types';
import { renderWithProviders } from './utils';

vi.mock('../services/analytics', () => ({
  listDashboardForms: vi.fn(),
  getAnalyticsOverview: vi.fn(),
  getAnalyticsTrends: vi.fn(),
  getAnalyticsSentiment: vi.fn(),
  getAnalyticsTopics: vi.fn(),
  getAnalyticsSources: vi.fn(),
  getQuestionStats: vi.fn(),
}));

vi.mock('../services/responses', () => ({
  listResponses: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, page_size: 5 }),
}));

const mocked = vi.mocked(analytics);

const EMPTY_FORMS: Paginated<FormSummary> = { items: [], total: 0, page: 1, page_size: 100 };

const OVERVIEW: AnalyticsOverview = {
  total_responses: 0,
  avg_rating: null,
  nps: null,
  positive_pct: 0,
  neutral_pct: 0,
  negative_pct: 0,
  analyzed_count: 0,
  date_from: '2026-01-01',
  date_to: '2026-01-30',
};

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.getAnalyticsOverview.mockResolvedValue(OVERVIEW);
    mocked.getAnalyticsTrends.mockResolvedValue({ interval: 'day', points: [] });
    mocked.getAnalyticsSentiment.mockResolvedValue({
      positive: 0, neutral: 0, negative: 0, pending: 0, failed: 0, skipped: 0,
    });
    mocked.getAnalyticsTopics.mockResolvedValue({ items: [] });
    mocked.getAnalyticsSources.mockResolvedValue({ link: 0, qr: 0 });
  });

  it('shows the empty state with a create-form CTA when the user has no forms', async () => {
    mocked.listDashboardForms.mockResolvedValue(EMPTY_FORMS);
    renderWithProviders(<DashboardPage />, { route: '/dashboard' });
    expect(await screen.findByRole('heading', { name: 'Create your first form' })).toBeInTheDocument();
    const cta = screen.getByRole('link', { name: /create your first form/i });
    expect(cta).toHaveAttribute('href', '/forms/new');
    expect(screen.queryByText('Total responses')).not.toBeInTheDocument();
  });

  it('shows KPIs and a no-responses hint when forms exist but the period is empty', async () => {
    const form: FormSummary = {
      id: 1,
      title: 'Survey',
      description: null,
      slug: 'abc',
      is_active: true,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      public_url: 'http://localhost:5173/f/abc',
      question_count: 3,
      response_count: 0,
      avg_sentiment_score: null,
    };
    mocked.listDashboardForms.mockResolvedValue({ ...EMPTY_FORMS, items: [form], total: 1 });
    renderWithProviders(<DashboardPage />, { route: '/dashboard' });
    expect(await screen.findByText(/no responses in the selected period/i)).toBeInTheDocument();
    expect(screen.getByText('Total responses')).toBeInTheDocument();
    expect(mocked.getAnalyticsOverview).toHaveBeenCalledWith(
      expect.objectContaining({ form_id: undefined, date_from: expect.any(String), date_to: expect.any(String) }),
    );
  });
});
