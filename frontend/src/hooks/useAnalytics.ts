import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  getAnalyticsOverview,
  getAnalyticsSentiment,
  getAnalyticsSources,
  getAnalyticsTopics,
  getAnalyticsTrends,
  getQuestionStats,
  listDashboardForms,
} from '../services/analytics';
import { listResponses } from '../services/responses';
import type { AnalyticsFilters, ResponseSummary, TrendInterval } from '../types';

export const analyticsKeys = {
  all: ['analytics'] as const,
  overview: (f: AnalyticsFilters) => ['analytics', 'overview', f] as const,
  trends: (f: AnalyticsFilters, interval: TrendInterval) => ['analytics', 'trends', f, interval] as const,
  sentiment: (f: AnalyticsFilters) => ['analytics', 'sentiment', f] as const,
  topics: (f: AnalyticsFilters, limit: number) => ['analytics', 'topics', f, limit] as const,
  sources: (f: AnalyticsFilters) => ['analytics', 'sources', f] as const,
  question: (questionId: number, f: AnalyticsFilters) => ['analytics', 'question', questionId, f] as const,
  forms: () => ['analytics', 'forms'] as const,
  latestNegative: (formIds: number[], f: AnalyticsFilters) => ['analytics', 'latest-negative', formIds, f] as const,
};

export function useAnalyticsOverview(filters: AnalyticsFilters) {
  return useQuery({
    queryKey: analyticsKeys.overview(filters),
    queryFn: () => getAnalyticsOverview(filters),
    placeholderData: keepPreviousData,
  });
}

export function useAnalyticsTrends(filters: AnalyticsFilters, interval: TrendInterval) {
  return useQuery({
    queryKey: analyticsKeys.trends(filters, interval),
    queryFn: () => getAnalyticsTrends(filters, interval),
    placeholderData: keepPreviousData,
  });
}

export function useAnalyticsSentiment(filters: AnalyticsFilters) {
  return useQuery({
    queryKey: analyticsKeys.sentiment(filters),
    queryFn: () => getAnalyticsSentiment(filters),
    placeholderData: keepPreviousData,
  });
}

export function useAnalyticsTopics(filters: AnalyticsFilters, limit = 10) {
  return useQuery({
    queryKey: analyticsKeys.topics(filters, limit),
    queryFn: () => getAnalyticsTopics(filters, limit),
    placeholderData: keepPreviousData,
  });
}

export function useAnalyticsSources(filters: AnalyticsFilters) {
  return useQuery({
    queryKey: analyticsKeys.sources(filters),
    queryFn: () => getAnalyticsSources(filters),
    placeholderData: keepPreviousData,
  });
}

export function useQuestionStats(questionId: number | undefined, filters: AnalyticsFilters = {}) {
  return useQuery({
    queryKey: analyticsKeys.question(questionId ?? 0, filters),
    queryFn: () => getQuestionStats(questionId ?? 0, filters),
    enabled: questionId !== undefined && questionId > 0,
  });
}

/** Owned forms (first 100) for the dashboard form selector. */
export function useDashboardForms() {
  return useQuery({
    queryKey: analyticsKeys.forms(),
    queryFn: listDashboardForms,
  });
}

export interface NegativeFeedbackItem extends ResponseSummary {
  form_title: string;
}

/**
 * Latest negative responses across the given forms (bounded: callers pass at most a handful of
 * form ids; each form contributes at most `limit` items, merged newest first).
 */
export function useLatestNegativeFeedback(
  forms: { id: number; title: string }[],
  filters: AnalyticsFilters,
  limit = 5,
) {
  const formIds = forms.map((f) => f.id);
  return useQuery({
    queryKey: analyticsKeys.latestNegative(formIds, filters),
    enabled: forms.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<NegativeFeedbackItem[]> => {
      const pages = await Promise.all(
        forms.map(async (form) => {
          const page = await listResponses(form.id, {
            sentiment: 'negative',
            page: 1,
            page_size: limit,
            date_from: filters.date_from,
            date_to: filters.date_to,
          });
          return page.items.map((item) => ({ ...item, form_title: form.title }));
        }),
      );
      return pages
        .flat()
        .sort((a, b) => Date.parse(b.submitted_at) - Date.parse(a.submitted_at))
        .slice(0, limit);
    },
  });
}
