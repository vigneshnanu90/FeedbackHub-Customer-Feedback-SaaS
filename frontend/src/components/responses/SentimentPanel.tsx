import { useEffect, useState } from 'react';
import { Alert, Blockquote, Button, Card, Group, Progress, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { IconAlertTriangle, IconQuote, IconRefresh, IconSparkles } from '@tabler/icons-react';
import { SentimentBadge } from '../common/SentimentBadge';
import { TopicChips } from '../common/TopicChips';
import { formatDateTime, formatPercent, formatScore } from '../../lib/format';
import type { SentimentOut } from '../../types';
import { scoreColor } from './utils';
import classes from './responses.module.css';

export interface SentimentPanelProps {
  sentiment: SentimentOut | null;
  onRetry: () => void;
  retrying?: boolean;
  /**
   * When the pending analysis was queued (ms timestamp or ISO string). Pending analyses carry no
   * timestamp of their own, so callers pass the submission / last re-queue time.
   */
  pendingSince?: number | string | null;
  /** How long `pending` may last before a retry is offered (default 2 minutes). */
  staleAfterMs?: number;
}

const DEFAULT_STALE_AFTER_MS = 2 * 60 * 1000;

function toMs(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const ms = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/** Current time, re-evaluated every `intervalMs` while `active`. */
function useNow(active: boolean, intervalMs = 15000): number {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [active, intervalMs]);
  return now;
}

/** AI sentiment card: label, score bar (-1..1), confidence, topics, summary and retry. */
export function SentimentPanel({
  sentiment,
  onRetry,
  retrying = false,
  pendingSince = null,
  staleAfterMs = DEFAULT_STALE_AFTER_MS,
}: SentimentPanelProps) {
  const status = sentiment?.status ?? null;
  const isPending = status === 'pending';
  const score = sentiment?.score ?? null;
  const now = useNow(isPending);
  const since = toMs(pendingSince);
  const isStalePending = isPending && since !== null && now - since > staleAfterMs;

  return (
    <Card padding="lg">
      <Stack gap="md">
        <Group justify="space-between" wrap="nowrap">
          <Group gap="xs" wrap="nowrap">
            <ThemeIcon variant="gradient" gradient={{ from: 'indigo', to: 'violet', deg: 135 }} radius="md">
              <IconSparkles size={18} />
            </ThemeIcon>
            <Title order={4}>AI sentiment</Title>
          </Group>
          <SentimentBadge sentiment={sentiment} size="md" />
        </Group>

        {status === 'completed' ? (
          <>
            {score !== null ? (
              <Stack gap={4}>
                <Group justify="space-between">
                  <Text size="sm" fw={500}>
                    Score
                  </Text>
                  <Text size="sm" fw={700} c={scoreColor(score)}>
                    {formatScore(score)}
                  </Text>
                </Group>
                <Progress
                  value={((Math.max(-1, Math.min(1, score)) + 1) / 2) * 100}
                  color={scoreColor(score)}
                  size="lg"
                  radius="xl"
                  aria-label={`Sentiment score ${formatScore(score)} on a scale from -1 to +1`}
                />
                <Group justify="space-between">
                  <Text size="xs" c="dimmed">
                    −1 Negative
                  </Text>
                  <Text size="xs" c="dimmed">
                    +1 Positive
                  </Text>
                </Group>
              </Stack>
            ) : null}
            {sentiment?.confidence !== null && sentiment?.confidence !== undefined ? (
              <Group justify="space-between">
                <Text size="sm" fw={500}>
                  Confidence
                </Text>
                <Text size="sm">{formatPercent(sentiment.confidence, { fromFraction: true, decimals: 0 })}</Text>
              </Group>
            ) : null}
            <Stack gap={6}>
              <Text size="sm" fw={500}>
                Topics
              </Text>
              <TopicChips topics={sentiment?.topics} emptyText="No topics detected" />
            </Stack>
            {sentiment?.summary ? (
              <Blockquote color="indigo" icon={<IconQuote size={18} />} iconSize={32} p="md" mt="xs">
                <Text size="sm" className={classes.preWrap}>
                  {sentiment.summary}
                </Text>
              </Blockquote>
            ) : null}
            <Text size="xs" c="dimmed">
              {sentiment?.model ? `Model ${sentiment.model} · ` : ''}
              Analyzed {formatDateTime(sentiment?.analyzed_at)}
            </Text>
          </>
        ) : null}

        {isPending && !isStalePending ? (
          <Text size="sm" c="dimmed">
            The response is being analyzed. This usually takes a few seconds — the panel updates automatically.
          </Text>
        ) : null}

        {isStalePending ? (
          <Alert color="yellow" variant="light" icon={<IconAlertTriangle size={18} />} title="Still analyzing?">
            <Text size="sm">
              This analysis has been pending for a while and may have stalled. You can retry it.
            </Text>
          </Alert>
        ) : null}

        {status === 'failed' ? (
          <Alert color="orange" variant="light" icon={<IconAlertTriangle size={18} />} title="Analysis failed">
            <Text size="sm" className={classes.preWrap}>
              {sentiment?.error || 'The AI service returned an error.'}
            </Text>
          </Alert>
        ) : null}

        {status === 'skipped' || status === null ? (
          <Text size="sm" c="dimmed">
            {sentiment?.error
              ? `Sentiment was not analyzed: ${sentiment.error}.`
              : 'This response has no text or score to analyze.'}
          </Text>
        ) : null}

        <Button
          variant={status === 'failed' || isStalePending ? 'filled' : 'light'}
          color={status === 'failed' ? 'orange' : isStalePending ? 'yellow' : 'indigo'}
          leftSection={<IconRefresh size={16} />}
          onClick={onRetry}
          loading={retrying}
          disabled={isPending && !isStalePending}
        >
          {status === 'failed' || isStalePending ? 'Retry analysis' : 'Re-run analysis'}
        </Button>
      </Stack>
    </Card>
  );
}

export default SentimentPanel;
