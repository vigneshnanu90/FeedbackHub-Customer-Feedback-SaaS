import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

type DateInput = string | number | Date | null | undefined;

function toDayjs(value: DateInput): dayjs.Dayjs | null {
  if (value === null || value === undefined || value === '') return null;
  const d = dayjs(value);
  return d.isValid() ? d : null;
}

/** e.g. "Mar 5, 2026". Returns "—" for empty/invalid input. */
export function formatDate(value: DateInput, fallback = '—'): string {
  const d = toDayjs(value);
  return d ? d.format('MMM D, YYYY') : fallback;
}

/** e.g. "Mar 5, 2026, 2:30 PM". */
export function formatDateTime(value: DateInput, fallback = '—'): string {
  const d = toDayjs(value);
  return d ? d.format('MMM D, YYYY, h:mm A') : fallback;
}

/** e.g. "3 hours ago". */
export function formatRelative(value: DateInput, fallback = '—'): string {
  const d = toDayjs(value);
  return d ? d.fromNow() : fallback;
}

/**
 * Format a percentage. Pass values already on a 0–100 scale (as the analytics API returns),
 * or set `fromFraction` for 0–1 values.
 */
export function formatPercent(
  value: number | null | undefined,
  options: { decimals?: number; fromFraction?: boolean; fallback?: string } = {},
): string {
  const { decimals = 1, fromFraction = false, fallback = '—' } = options;
  if (value === null || value === undefined || Number.isNaN(value)) return fallback;
  const pct = fromFraction ? value * 100 : value;
  return `${pct.toFixed(decimals)}%`;
}

/** Thousands-separated integer, e.g. 12,345. */
export function formatNumber(value: number | null | undefined, fallback = '—'): string {
  if (value === null || value === undefined || Number.isNaN(value)) return fallback;
  return new Intl.NumberFormat().format(value);
}

/** Sentiment score in [-1, 1] → signed string, e.g. "+0.62". */
export function formatScore(value: number | null | undefined, fallback = '—'): string {
  if (value === null || value === undefined || Number.isNaN(value)) return fallback;
  const fixed = value.toFixed(2);
  return value > 0 ? `+${fixed}` : fixed;
}

/** Date → "YYYY-MM-DD" (API query format). */
export function toApiDate(value: DateInput): string | undefined {
  const d = toDayjs(value);
  return d ? d.format('YYYY-MM-DD') : undefined;
}

/** Truncate long text with an ellipsis. */
export function truncate(text: string | null | undefined, max = 120): string {
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}
