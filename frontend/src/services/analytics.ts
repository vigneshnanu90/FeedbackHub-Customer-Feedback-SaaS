import { api } from './api';
import type {
  AnalyticsFilters,
  AnalyticsOverview,
  FormSummary,
  Paginated,
  QuestionStats,
  SentimentCounts,
  SourceCounts,
  TopicsResponse,
  TrendInterval,
  TrendsResponse,
} from '../types';

function filterParams(filters: AnalyticsFilters): Record<string, string | number> {
  const params: Record<string, string | number> = {};
  if (filters.form_id !== undefined) params.form_id = filters.form_id;
  if (filters.date_from) params.date_from = filters.date_from;
  if (filters.date_to) params.date_to = filters.date_to;
  return params;
}

/** GET /analytics/overview */
export async function getAnalyticsOverview(filters: AnalyticsFilters): Promise<AnalyticsOverview> {
  const { data } = await api.get<AnalyticsOverview>('/analytics/overview', { params: filterParams(filters) });
  return data;
}

/** GET /analytics/trends */
export async function getAnalyticsTrends(
  filters: AnalyticsFilters,
  interval: TrendInterval = 'day',
): Promise<TrendsResponse> {
  const { data } = await api.get<TrendsResponse>('/analytics/trends', {
    params: { ...filterParams(filters), interval },
  });
  return data;
}

/** GET /analytics/sentiment */
export async function getAnalyticsSentiment(filters: AnalyticsFilters): Promise<SentimentCounts> {
  const { data } = await api.get<SentimentCounts>('/analytics/sentiment', { params: filterParams(filters) });
  return data;
}

/** GET /analytics/topics */
export async function getAnalyticsTopics(filters: AnalyticsFilters, limit = 10): Promise<TopicsResponse> {
  const { data } = await api.get<TopicsResponse>('/analytics/topics', {
    params: { ...filterParams(filters), limit },
  });
  return data;
}

/** GET /analytics/sources */
export async function getAnalyticsSources(filters: AnalyticsFilters): Promise<SourceCounts> {
  const { data } = await api.get<SourceCounts>('/analytics/sources', { params: filterParams(filters) });
  return data;
}

/** GET /analytics/questions/{question_id} (form_id filter is ignored by the backend here). */
export async function getQuestionStats(
  questionId: number,
  filters: Omit<AnalyticsFilters, 'form_id'> = {},
): Promise<QuestionStats> {
  const { data } = await api.get<QuestionStats>(`/analytics/questions/${questionId}`, {
    params: filterParams(filters),
  });
  return data;
}

/** GET /forms?page_size=100 — owned forms for the dashboard form selector. */
export async function listDashboardForms(): Promise<Paginated<FormSummary>> {
  const { data } = await api.get<Paginated<FormSummary>>('/forms', { params: { page: 1, page_size: 100 } });
  return data;
}
