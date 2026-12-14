import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { SentimentBadge } from '../components/common/SentimentBadge';
import type { SentimentOut } from '../types';
import { renderWithMantine } from './utils';

function sentiment(overrides: Partial<SentimentOut>): SentimentOut {
  return {
    status: 'completed',
    label: 'positive',
    score: 0.8,
    confidence: 0.9,
    topics: [],
    summary: null,
    model: 'gpt',
    error: null,
    analyzed_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe('SentimentBadge', () => {
  it.each([
    ['positive', /positive/i],
    ['neutral', /neutral/i],
    ['negative', /negative/i],
  ] as const)('renders a completed %s badge', (label, text) => {
    renderWithMantine(<SentimentBadge sentiment={sentiment({ label })} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('shows the signed score when requested', () => {
    renderWithMantine(<SentimentBadge sentiment={sentiment({ score: 0.62 })} showScore />);
    expect(screen.getByText(/\+0\.62/)).toBeInTheDocument();
  });

  it('wraps a completed badge with a summary tooltip without breaking rendering', () => {
    renderWithMantine(<SentimentBadge sentiment={sentiment({ label: 'negative', summary: 'Unhappy' })} />);
    expect(screen.getByText(/negative/i)).toBeInTheDocument();
  });

  it('renders "Analyzing…" for pending analyses', () => {
    renderWithMantine(<SentimentBadge sentiment={sentiment({ status: 'pending', label: null })} />);
    expect(screen.getByText('Analyzing…')).toBeInTheDocument();
  });

  it('renders "Analysis failed" for failed analyses (with or without an error)', () => {
    const { unmount } = renderWithMantine(
      <SentimentBadge sentiment={sentiment({ status: 'failed', label: null, error: 'timeout' })} />,
    );
    expect(screen.getByText('Analysis failed')).toBeInTheDocument();
    unmount();
    renderWithMantine(<SentimentBadge sentiment={sentiment({ status: 'failed', label: null })} />);
    expect(screen.getByText('Analysis failed')).toBeInTheDocument();
  });

  it('renders "No sentiment" for skipped and missing analyses', () => {
    const { unmount } = renderWithMantine(<SentimentBadge sentiment={sentiment({ status: 'skipped', label: null })} />);
    expect(screen.getByText('No sentiment')).toBeInTheDocument();
    unmount();
    renderWithMantine(<SentimentBadge sentiment={null} />);
    expect(screen.getByText('No sentiment')).toBeInTheDocument();
  });
});
