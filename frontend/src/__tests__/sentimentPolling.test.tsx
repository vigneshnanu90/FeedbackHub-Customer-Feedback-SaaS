import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { SentimentPanel } from '../components/responses/SentimentPanel';
import {
  SENTIMENT_POLL_MAX_UPDATES,
  SENTIMENT_POLL_MS,
  SENTIMENT_STALE_MS,
  clearRequeued,
  markRequeued,
  pendingSince,
  sentimentPollInterval,
} from '../hooks/useResponses';
import type { SentimentOut } from '../types';
import { renderWithMantine } from './utils';

const NOW = Date.parse('2026-06-01T12:00:00Z');

const PENDING: SentimentOut = {
  status: 'pending',
  label: null,
  score: null,
  confidence: null,
  topics: [],
  summary: null,
  model: null,
  error: null,
  analyzed_at: null,
};

describe('sentimentPollInterval', () => {
  afterEach(() => clearRequeued());

  it('does not poll without pending rows', () => {
    expect(sentimentPollInterval([], 0, NOW)).toBe(false);
  });

  it('polls fresh pending rows', () => {
    expect(sentimentPollInterval([NOW - 10_000], 3, NOW)).toBe(SENTIMENT_POLL_MS);
  });

  it('stops after ~30 refetches', () => {
    expect(sentimentPollInterval([NOW - 3 * 60_000], SENTIMENT_POLL_MAX_UPDATES, NOW)).toBe(false);
  });

  it('stops when pending rows are older than 5 minutes', () => {
    expect(sentimentPollInterval([NOW - SENTIMENT_STALE_MS - 1], 1, NOW)).toBe(false);
  });

  it('a recent re-queue restarts polling even after the refetch budget is used', () => {
    expect(sentimentPollInterval([NOW - 5_000], SENTIMENT_POLL_MAX_UPDATES + 10, NOW)).toBe(SENTIMENT_POLL_MS);
  });

  it('pendingSince uses the latest of submission and local re-queues', () => {
    const item = { id: 5, form_id: 2, submitted_at: '2026-06-01T10:00:00Z' };
    expect(pendingSince(item)).toBe(Date.parse('2026-06-01T10:00:00Z'));
    markRequeued('form', 2, NOW - 1000);
    expect(pendingSince(item)).toBe(NOW - 1000);
    markRequeued('response', 5, NOW);
    expect(pendingSince(item)).toBe(NOW);
  });
});

describe('SentimentPanel pending state', () => {
  afterEach(() => vi.restoreAllMocks());

  it('disables retry while a fresh analysis is pending', () => {
    renderWithMantine(<SentimentPanel sentiment={PENDING} onRetry={() => undefined} pendingSince={Date.now()} />);
    expect(screen.getByText(/being analyzed/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /re-run analysis/i })).toBeDisabled();
  });

  it('offers "Retry analysis" when pending for more than 2 minutes', () => {
    const onRetry = vi.fn();
    renderWithMantine(
      <SentimentPanel sentiment={PENDING} onRetry={onRetry} pendingSince={new Date(Date.now() - 3 * 60_000).toISOString()} />,
    );
    expect(screen.getByText('Still analyzing?')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: /retry analysis/i });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
