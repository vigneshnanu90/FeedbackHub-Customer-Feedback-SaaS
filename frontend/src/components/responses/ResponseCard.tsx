import { Link } from 'react-router-dom';
import { Avatar, Card, Group, Rating, Stack, Text, Tooltip } from '@mantine/core';
import { SentimentBadge } from '../common/SentimentBadge';
import { TopicChips } from '../common/TopicChips';
import { formatDateTime, formatRelative } from '../../lib/format';
import type { ResponseSummary } from '../../types';
import { NpsBadge } from './NpsBadge';
import { SourceBadge } from './SourceBadge';
import classes from './responses.module.css';

export interface ResponseCardProps {
  response: ResponseSummary;
}

function initials(name: string | null): string {
  if (!name) return '?';
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

/** Clickable inbox card linking to /responses/:id. */
export function ResponseCard({ response }: ResponseCardProps) {
  const displayName = response.respondent_name || 'Anonymous';
  return (
    <Card
      component={Link}
      to={`/responses/${response.id}`}
      padding="md"
      className={classes.cardLink}
      aria-label={`Response from ${displayName}, ${formatRelative(response.submitted_at)}`}
    >
      <Stack gap="sm">
        <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
          <Group gap="sm" wrap="nowrap" miw={0}>
            <Avatar radius="xl" color={response.respondent_name ? 'indigo' : 'gray'} size="md">
              {initials(response.respondent_name)}
            </Avatar>
            <Stack gap={0} miw={0}>
              <Text fw={600} size="sm" truncate="end" c={response.respondent_name ? undefined : 'dimmed'}>
                {displayName}
              </Text>
              {response.respondent_email ? (
                <Text size="xs" c="dimmed" truncate="end">
                  {response.respondent_email}
                </Text>
              ) : null}
            </Stack>
          </Group>
          <Group gap="xs" wrap="nowrap">
            <Tooltip label={formatDateTime(response.submitted_at)} withArrow>
              <Text size="xs" c="dimmed" visibleFrom="xs">
                {formatRelative(response.submitted_at)}
              </Text>
            </Tooltip>
            <SourceBadge source={response.source} />
          </Group>
        </Group>

        {response.rating !== null || response.nps !== null ? (
          <Group gap="md">
            {response.rating !== null ? (
              <Group gap={6}>
                <Rating
                  value={response.rating}
                  count={Math.max(response.rating_max ?? 5, response.rating)}
                  readOnly
                  size="sm"
                  aria-label={`Rating ${response.rating} of ${response.rating_max ?? 5}`}
                />
                <Text size="xs" c="dimmed">
                  {response.rating}/{response.rating_max ?? 5}
                </Text>
              </Group>
            ) : null}
            {response.nps !== null ? <NpsBadge score={response.nps} /> : null}
          </Group>
        ) : null}

        {response.excerpt ? (
          <Text size="sm" lineClamp={2} className={classes.preWrap}>
            {response.excerpt}
          </Text>
        ) : (
          <Text size="sm" c="dimmed" fs="italic">
            No written feedback
          </Text>
        )}

        <Group justify="space-between" gap="xs" wrap="wrap">
          <Group gap="xs" wrap="wrap">
            <SentimentBadge sentiment={response.sentiment} />
            <TopicChips topics={response.sentiment?.topics} max={3} size="xs" />
          </Group>
          <Text size="xs" c="dimmed" hiddenFrom="xs">
            {formatRelative(response.submitted_at)}
          </Text>
        </Group>
      </Stack>
    </Card>
  );
}

export default ResponseCard;
