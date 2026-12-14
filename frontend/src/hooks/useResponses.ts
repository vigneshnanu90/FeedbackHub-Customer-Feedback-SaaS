import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notifications } from '@mantine/notifications';
import { getErrorMessage } from '../services/api';
import {
  analyzePending,
  analyzeResponse,
  deleteResponse,
  getInboxForm,
  getResponse,
  listResponses,
} from '../services/responses';
import type { ResponseDetail, ResponseListParams, SentimentOut } from '../types';

/** Poll interval while any visible analysis is still pending. */
export const SENTIMENT_POLL_MS = 4000;
/** Stop polling a query after this many data updates (~2 minutes at SENTIMENT_POLL_MS). */
export const SENTIMENT_POLL_MAX_UPDATES = 30;
/** Pending analyses older than this are treated as stalled: polling stops. */
export const SENTIMENT_STALE_MS = 5 * 60 * 1000;
/** After an explicit (re-)queue, keep polling for this long even if the response is old. */
export const SENTIMENT_REQUEUE_POLL_WINDOW_MS = SENTIMENT_POLL_MAX_UPDATES * SENTIMENT_POLL_MS;
/** After this long in `pending`, the detail view offers "Retry analysis". */
export const SENTIMENT_RETRY_HINT_MS = 2 * 60 * 1000;

// When this browser last queued analysis, per response (`r:<id>`) or per form (`f:<id>`).
const requeuedAt = new Map<string, number>();

/** Record that analysis was (re-)queued now for a response or a whole form. */
export function markRequeued(kind: 'response' | 'form', id: number, at: number = Date.now()): void {
  requeuedAt.set(`${kind === 'response' ? 'r' : 'f'}:${id}`, at);
}

/** Timestamp (ms) of the last local re-queue of a response or form, or 0. */
export function getRequeuedAt(kind: 'response' | 'form', id: number): number {
  return requeuedAt.get(`${kind === 'response' ? 'r' : 'f'}:${id}`) ?? 0;
}

/** Test helper: forget all recorded re-queues. */
export function clearRequeued(): void {
  requeuedAt.clear();
}

/**
 * When a pending analysis was (most recently) queued, best effort: the response's submission time,
 * or a later local re-queue of the response or its form.
 */
export function pendingSince(item: { id: number; form_id: number; submitted_at: string }): number {
  const submitted = Date.parse(item.submitted_at);
  return Math.max(
    Number.isFinite(submitted) ? submitted : 0,
    getRequeuedAt('response', item.id),
    getRequeuedAt('form', item.form_id),
  );
}

/**
 * Poll interval for a query showing `pendingTimes` (ms timestamps of pending analyses), or false.
 * Polls only while something is pending that is younger than SENTIMENT_STALE_MS, and stops after
 * SENTIMENT_POLL_MAX_UPDATES refetches unless the analysis was re-queued recently.
 */
export function sentimentPollInterval(
  pendingTimes: number[],
  dataUpdateCount: number,
  now: number = Date.now(),
): number | false {
  if (pendingTimes.length === 0) return false;
  const newest = Math.max(...pendingTimes);
  const age = now - newest;
  if (age >= SENTIMENT_STALE_MS) return false;
  const recentlyRequeued = age < SENTIMENT_REQUEUE_POLL_WINDOW_MS;
  if (dataUpdateCount >= SENTIMENT_POLL_MAX_UPDATES && !recentlyRequeued) return false;
  return SENTIMENT_POLL_MS;
}

export const responseKeys = {
  all: ['responses'] as const,
  lists: () => ['responses', 'list'] as const,
  formLists: (formId: number) => ['responses', 'list', formId] as const,
  list: (formId: number, params: ResponseListParams) => ['responses', 'list', formId, params] as const,
  detail: (responseId: number) => ['responses', 'detail', responseId] as const,
  form: (formId: number) => ['responses', 'form', formId] as const,
};

function isPending(sentiment: SentimentOut | null | undefined): boolean {
  return sentiment?.status === 'pending';
}

/** Paginated, filtered responses of a form; polls while any item is pending analysis. */
export function useResponsesList(formId: number, params: ResponseListParams) {
  return useQuery({
    queryKey: responseKeys.list(formId, params),
    queryFn: () => listResponses(formId, params),
    enabled: Number.isFinite(formId) && formId > 0,
    placeholderData: keepPreviousData,
    refetchInterval: (query) =>
      sentimentPollInterval(
        (query.state.data?.items ?? []).filter((item) => isPending(item.sentiment)).map(pendingSince),
        query.state.dataUpdateCount,
      ),
  });
}

/** Form metadata (title) for the inbox header. */
export function useInboxForm(formId: number) {
  return useQuery({
    queryKey: responseKeys.form(formId),
    queryFn: () => getInboxForm(formId),
    enabled: Number.isFinite(formId) && formId > 0,
  });
}

/** Single response detail; polls while its analysis is pending. */
export function useResponse(responseId: number) {
  return useQuery({
    queryKey: responseKeys.detail(responseId),
    queryFn: () => getResponse(responseId),
    enabled: Number.isFinite(responseId) && responseId > 0,
    refetchInterval: (query) => {
      const data = query.state.data;
      return sentimentPollInterval(
        data && isPending(data.sentiment) ? [pendingSince(data)] : [],
        query.state.dataUpdateCount,
      );
    },
  });
}

/** Delete a response, then refresh lists and analytics. */
export function useDeleteResponse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (responseId: number) => deleteResponse(responseId),
    onSuccess: (_data, responseId) => {
      queryClient.removeQueries({ queryKey: responseKeys.detail(responseId) });
      void queryClient.invalidateQueries({ queryKey: responseKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      void queryClient.invalidateQueries({ queryKey: ['forms'] });
      notifications.show({ color: 'teal', title: 'Response deleted', message: 'The response was removed.' });
    },
    onError: (error) => {
      notifications.show({ color: 'red', title: 'Could not delete response', message: getErrorMessage(error) });
    },
  });
}

/** Re-run sentiment analysis for one response (detail switches to pending and starts polling). */
export function useAnalyzeResponse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (responseId: number) => analyzeResponse(responseId),
    onSuccess: (sentiment, responseId) => {
      markRequeued('response', responseId);
      queryClient.setQueryData<ResponseDetail>(responseKeys.detail(responseId), (old) =>
        old ? { ...old, sentiment } : old,
      );
      void queryClient.invalidateQueries({ queryKey: responseKeys.detail(responseId) });
      void queryClient.invalidateQueries({ queryKey: responseKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      notifications.show({ color: 'indigo', title: 'Analysis queued', message: 'Sentiment is being re-analyzed.' });
    },
    onError: (error) => {
      notifications.show({ color: 'red', title: 'Could not start analysis', message: getErrorMessage(error) });
    },
  });
}

/** Re-queue all pending/failed analyses of a form. */
export function useAnalyzePending(formId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => analyzePending(formId),
    onSuccess: ({ queued }) => {
      if (queued > 0) markRequeued('form', formId);
      void queryClient.invalidateQueries({ queryKey: responseKeys.formLists(formId) });
      void queryClient.invalidateQueries({ queryKey: ['analytics'] });
      notifications.show({
        color: queued > 0 ? 'indigo' : 'gray',
        title: queued > 0 ? 'Analysis queued' : 'Nothing to analyze',
        message:
          queued > 0
            ? `${queued} response${queued === 1 ? '' : 's'} queued for sentiment analysis.`
            : 'All responses are already analyzed.',
      });
    },
    onError: (error) => {
      notifications.show({ color: 'red', title: 'Could not queue analysis', message: getErrorMessage(error) });
    },
  });
}
