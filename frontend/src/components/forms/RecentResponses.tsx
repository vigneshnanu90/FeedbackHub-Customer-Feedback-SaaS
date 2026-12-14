import { Button, Card, Group, Rating, Skeleton, Stack, Text, Title, UnstyledButton, Badge } from '@mantine/core';
import { IconArrowRight, IconInbox, IconQrcode, IconLink } from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router-dom';
import { useRecentResponses } from '../../hooks/useForms';
import { SOURCE_LABELS } from '../../lib/constants';
import { formatRelative } from '../../lib/format';
import { getErrorMessage } from '../../services/api';
import type { ResponseSummary } from '../../types';
import { EmptyState } from '../common/EmptyState';
import { ErrorState } from '../common/ErrorState';
import { SentimentBadge } from '../common/SentimentBadge';
import classes from './RecentResponses.module.css';

export interface RecentResponsesProps {
  formId: number;
  publicUrl: string;
  /** Number of responses to show. */
  limit?: number;
}

function ResponseRow({ response }: { response: ResponseSummary }) {
  const navigate = useNavigate();
  const SourceIcon = response.source === 'qr' ? IconQrcode : IconLink;
  const who = response.respondent_name || response.respondent_email || 'Anonymous';
  return (
    <UnstyledButton
      className={classes.row}
      onClick={() => navigate(`/responses/${response.id}`)}
      aria-label={`Open response from ${who}`}
    >
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
        <Stack gap={4} miw={0} flex={1}>
          <Group gap="xs" wrap="wrap">
            <Text size="sm" fw={600} truncate="end" maw={220}>
              {who}
            </Text>
            <Text size="xs" c="dimmed">
              {formatRelative(response.submitted_at)}
            </Text>
            <Badge size="xs" variant="outline" color="gray" leftSection={<SourceIcon size={10} />}>
              {SOURCE_LABELS[response.source]}
            </Badge>
          </Group>
          {response.rating !== null ? (
            <Rating
              value={response.rating}
              count={response.rating_max ?? 5}
              readOnly
              size="xs"
              aria-label={`Rated ${response.rating} of ${response.rating_max ?? 5}`}
            />
          ) : null}
          {response.nps !== null ? (
            <Text size="xs" c="dimmed">
              NPS: <b>{response.nps}</b>/10
            </Text>
          ) : null}
          <Text size="sm" c={response.excerpt ? undefined : 'dimmed'} lineClamp={2}>
            {response.excerpt || 'No written feedback'}
          </Text>
        </Stack>
        <SentimentBadge sentiment={response.sentiment} />
      </Group>
    </UnstyledButton>
  );
}

/** Latest responses for a form, linking to the full inbox. */
export function RecentResponses({ formId, publicUrl, limit = 5 }: RecentResponsesProps) {
  const { data, isLoading, isError, error, refetch } = useRecentResponses(formId, limit);

  return (
    <Card>
      <Group justify="space-between" mb="sm">
        <Title order={4}>Recent responses</Title>
        <Button
          component={Link}
          to={`/forms/${formId}/responses`}
          variant="subtle"
          size="compact-sm"
          rightSection={<IconArrowRight size={14} />}
        >
          View all
        </Button>
      </Group>
      {isLoading ? (
        <Stack gap="sm">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} h={64} />
          ))}
        </Stack>
      ) : isError ? (
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          bare
          icon={IconInbox}
          title="No responses yet"
          description="Share the public link or QR code to start collecting feedback."
          action={
            <Button component="a" href={publicUrl} target="_blank" rel="noopener noreferrer" variant="light">
              Open public form
            </Button>
          }
        />
      ) : (
        <Stack gap={0}>
          {data.items.map((response) => (
            <ResponseRow key={response.id} response={response} />
          ))}
        </Stack>
      )}
    </Card>
  );
}

export default RecentResponses;
