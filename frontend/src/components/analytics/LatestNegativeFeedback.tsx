import { Link } from 'react-router-dom';
import { Anchor, Group, Stack, Text, ThemeIcon, UnstyledButton } from '@mantine/core';
import { IconChevronRight, IconMoodHappy } from '@tabler/icons-react';
import { SentimentBadge } from '../common/SentimentBadge';
import { TopicChips } from '../common/TopicChips';
import type { NegativeFeedbackItem } from '../../hooks/useAnalytics';
import { formatRelative } from '../../lib/format';
import { ChartCard } from './ChartCard';
import classes from './analytics.module.css';

export interface LatestNegativeFeedbackProps {
  items: NegativeFeedbackItem[] | undefined;
  loading?: boolean;
  /** Shown under the title, e.g. which forms were scanned. */
  scopeNote?: string;
}

/** The most recent negative responses, linking to their detail pages. */
export function LatestNegativeFeedback({ items, loading = false, scopeNote }: LatestNegativeFeedbackProps) {
  const list = items ?? [];
  return (
    <ChartCard
      title="Latest negative feedback"
      description={scopeNote ?? 'Respond quickly to unhappy customers'}
      loading={loading && !items}
      height={220}
    >
      {list.length === 0 ? (
        <Group gap="sm" py="lg" justify="center">
          <ThemeIcon variant="light" color="teal" radius="xl" size="lg">
            <IconMoodHappy size={20} />
          </ThemeIcon>
          <Text size="sm" c="dimmed">
            No negative feedback in this period. Nice work!
          </Text>
        </Group>
      ) : (
        <Stack gap={4}>
          {list.map((item) => (
            <UnstyledButton
              key={item.id}
              component={Link}
              to={`/responses/${item.id}`}
              className={classes.row}
              aria-label={`Open negative response from ${item.respondent_name || 'Anonymous'}`}
            >
              <Group justify="space-between" wrap="nowrap" gap="sm">
                <Stack gap={4} miw={0} flex={1}>
                  <Group gap="xs" wrap="wrap">
                    <Text size="sm" fw={600}>
                      {item.respondent_name || 'Anonymous'}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {item.form_title} · {formatRelative(item.submitted_at)}
                    </Text>
                  </Group>
                  <Text size="sm" lineClamp={2} className={classes.preWrap}>
                    {item.sentiment?.summary || item.excerpt || 'No written feedback'}
                  </Text>
                  <Group gap="xs">
                    <SentimentBadge sentiment={item.sentiment} size="xs" showScore />
                    <TopicChips topics={item.sentiment?.topics} max={3} size="xs" color="red" />
                  </Group>
                </Stack>
                <IconChevronRight size={18} color="var(--mantine-color-gray-5)" aria-hidden />
              </Group>
            </UnstyledButton>
          ))}
          <Anchor component={Link} to="/forms" size="xs" ta="right" mt="xs">
            View all forms
          </Anchor>
        </Stack>
      )}
    </ChartCard>
  );
}

export default LatestNegativeFeedback;
