import { Badge, Loader, Tooltip, type MantineSize } from '@mantine/core';
import { IconAlertCircle, IconMoodHappy, IconMoodNeutral, IconMoodSad } from '@tabler/icons-react';
import { SENTIMENT_COLORS, SENTIMENT_LABELS } from '../../lib/constants';
import { formatScore } from '../../lib/format';
import type { SentimentLabel, SentimentOut } from '../../types';

export interface SentimentBadgeProps {
  sentiment: SentimentOut | null;
  size?: MantineSize;
  /** Show the numeric score next to the label for completed analyses. */
  showScore?: boolean;
}

const SENTIMENT_ICONS = {
  positive: IconMoodHappy,
  neutral: IconMoodNeutral,
  negative: IconMoodSad,
} as const satisfies Record<SentimentLabel, unknown>;

export function SentimentBadge({ sentiment, size = 'sm', showScore = false }: SentimentBadgeProps) {
  if (sentiment?.status === 'completed' && sentiment.label) {
    const label = sentiment.label;
    const IconComponent = SENTIMENT_ICONS[label];
    const badge = (
      <Badge
        color={SENTIMENT_COLORS[label]}
        variant="light"
        size={size}
        leftSection={<IconComponent size={14} />}
      >
        {SENTIMENT_LABELS[label]}
        {showScore && sentiment.score !== null ? ` ${formatScore(sentiment.score)}` : ''}
      </Badge>
    );
    return sentiment.summary ? (
      <Tooltip label={sentiment.summary} multiline maw={320} withArrow>
        {badge}
      </Tooltip>
    ) : (
      badge
    );
  }

  if (sentiment?.status === 'pending') {
    return (
      <Badge color="indigo" variant="light" size={size} leftSection={<Loader size={10} color="indigo" />}>
        Analyzing…
      </Badge>
    );
  }

  if (sentiment?.status === 'failed') {
    const badge = (
      <Badge color="orange" variant="light" size={size} leftSection={<IconAlertCircle size={14} />}>
        Analysis failed
      </Badge>
    );
    return sentiment.error ? (
      <Tooltip label={sentiment.error} multiline maw={320} withArrow>
        {badge}
      </Tooltip>
    ) : (
      badge
    );
  }

  return (
    <Badge color="gray" variant="light" size={size}>
      No sentiment
    </Badge>
  );
}

export default SentimentBadge;
