import { Group, Text, ThemeIcon, Tooltip } from '@mantine/core';
import { formatScore } from '../../lib/format';
import { getScoreAppearance } from './scoreAppearance';

export interface SentimentScoreProps {
  score: number | null | undefined;
}

/** Average sentiment score rendered as a colored mood icon + signed number. */
export function SentimentScore({ score }: SentimentScoreProps) {
  const appearance = getScoreAppearance(score);
  const ScoreIcon = appearance.icon;
  const hasScore = score !== null && score !== undefined;
  return (
    <Tooltip label={hasScore ? `Average sentiment: ${appearance.label}` : 'No analyzed responses yet'} withArrow>
      <Group gap={6} wrap="nowrap">
        <ThemeIcon size="sm" radius="xl" variant="light" color={appearance.color}>
          <ScoreIcon size={14} />
        </ThemeIcon>
        <Text size="sm" fw={600} c={hasScore ? appearance.color : 'dimmed'}>
          {hasScore ? formatScore(score) : '—'}
        </Text>
      </Group>
    </Tooltip>
  );
}

export default SentimentScore;
