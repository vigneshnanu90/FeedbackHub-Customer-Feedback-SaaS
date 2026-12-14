import type { ResponseListParams, ResponseSource, SentimentFilter } from '../../types';

export type NpsCategory = 'detractor' | 'passive' | 'promoter';

export function npsCategory(score: number): NpsCategory {
  if (score <= 6) return 'detractor';
  if (score <= 8) return 'passive';
  return 'promoter';
}

export const NPS_CATEGORY_META: Record<NpsCategory, { label: string; color: string }> = {
  detractor: { label: 'Detractor', color: 'red' },
  passive: { label: 'Passive', color: 'yellow' },
  promoter: { label: 'Promoter', color: 'teal' },
};

/** Mantine color for a sentiment score in [-1, 1]. */
export function scoreColor(score: number): string {
  if (score >= 0.25) return 'teal';
  if (score <= -0.25) return 'red';
  return 'gray';
}

// ---------------------------------------------------------------------------
// Inbox filters <-> URL search params
// ---------------------------------------------------------------------------

export interface InboxFilters {
  sentiment: SentimentFilter | null;
  source: ResponseSource | null;
  minRating: number | null;
  maxRating: number | null;
  dateFrom: string | null;
  dateTo: string | null;
  q: string;
  page: number;
}

const SENTIMENT_VALUES: readonly SentimentFilter[] = ['positive', 'neutral', 'negative', 'pending', 'failed', 'skipped'];
const SOURCE_VALUES: readonly ResponseSource[] = ['link', 'qr'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseIntParam(value: string | null, min: number, max: number): number | null {
  if (value === null || value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

export function parseInboxFilters(params: URLSearchParams): InboxFilters {
  const sentiment = params.get('sentiment');
  const source = params.get('source');
  const dateFrom = params.get('from');
  const dateTo = params.get('to');
  return {
    sentiment: SENTIMENT_VALUES.find((v) => v === sentiment) ?? null,
    source: SOURCE_VALUES.find((v) => v === source) ?? null,
    minRating: parseIntParam(params.get('min_rating'), 1, 10),
    maxRating: parseIntParam(params.get('max_rating'), 1, 10),
    dateFrom: dateFrom && DATE_RE.test(dateFrom) ? dateFrom : null,
    dateTo: dateTo && DATE_RE.test(dateTo) ? dateTo : null,
    q: params.get('q') ?? '',
    page: parseIntParam(params.get('page'), 1, 100_000) ?? 1,
  };
}

export function inboxFiltersToSearchParams(filters: InboxFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.sentiment) params.set('sentiment', filters.sentiment);
  if (filters.source) params.set('source', filters.source);
  if (filters.minRating !== null) params.set('min_rating', String(filters.minRating));
  if (filters.maxRating !== null) params.set('max_rating', String(filters.maxRating));
  if (filters.dateFrom) params.set('from', filters.dateFrom);
  if (filters.dateTo) params.set('to', filters.dateTo);
  if (filters.q.trim()) params.set('q', filters.q.trim());
  if (filters.page > 1) params.set('page', String(filters.page));
  return params;
}

export function inboxFiltersToListParams(filters: InboxFilters, pageSize: number): ResponseListParams {
  return {
    page: filters.page,
    page_size: pageSize,
    sentiment: filters.sentiment ?? undefined,
    source: filters.source ?? undefined,
    min_rating: filters.minRating ?? undefined,
    max_rating: filters.maxRating ?? undefined,
    date_from: filters.dateFrom ?? undefined,
    date_to: filters.dateTo ?? undefined,
    q: filters.q.trim() || undefined,
  };
}

export function countActiveFilters(filters: InboxFilters): number {
  return [
    filters.sentiment,
    filters.source,
    filters.minRating,
    filters.maxRating,
    filters.dateFrom,
    filters.q.trim() || null,
  ].filter((v) => v !== null).length;
}
