import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Anchor,
  Avatar,
  Card,
  Container,
  Divider,
  Grid,
  Group,
  Skeleton,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconArrowLeft, IconCalendar, IconMail, IconMoodEmpty } from '@tabler/icons-react';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { PageHeader } from '../components/common/PageHeader';
import { AnswerItem } from '../components/responses/AnswerItem';
import { DeleteResponseButton } from '../components/responses/DeleteResponseButton';
import { SentimentPanel } from '../components/responses/SentimentPanel';
import { SourceBadge } from '../components/responses/SourceBadge';
import { pendingSince, useAnalyzeResponse, useDeleteResponse, useResponse } from '../hooks/useResponses';
import { formatDateTime, formatRelative } from '../lib/format';
import { getErrorMessage, getErrorStatus } from '../services/api';

function DetailSkeleton() {
  return (
    <Grid gap="md" aria-busy="true" aria-label="Loading response">
      <Grid.Col span={{ base: 12, md: 7 }}>
        <Skeleton h={360} radius="md" />
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 5 }}>
        <Stack gap="md">
          <Skeleton h={140} radius="md" />
          <Skeleton h={260} radius="md" />
        </Stack>
      </Grid.Col>
    </Grid>
  );
}

export default function ResponseDetailPage() {
  const { responseId: responseIdParam } = useParams<{ responseId: string }>();
  const responseId = Number(responseIdParam);
  const navigate = useNavigate();

  const { data: response, isLoading, isError, error, refetch } = useResponse(responseId);
  const analyze = useAnalyzeResponse();
  const remove = useDeleteResponse();

  if (isLoading) {
    return (
      <Container size="lg" py="md">
        <Skeleton h={36} w={300} mb="lg" />
        <DetailSkeleton />
      </Container>
    );
  }

  if (isError || !response) {
    const notFound = getErrorStatus(error) === 404 || (!isError && !response);
    return (
      <Container size="lg" py="md">
        {notFound ? (
          <EmptyState
            icon={IconMoodEmpty}
            title="Response not found"
            description="It may have been deleted, or it belongs to another account."
            action={
              <Anchor component={Link} to="/forms">
                Go to your forms
              </Anchor>
            }
          />
        ) : (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        )}
      </Container>
    );
  }

  const inboxPath = `/forms/${response.form_id}/responses`;
  const displayName = response.respondent_name || 'Anonymous';

  const handleDelete = () => {
    remove.mutate(response.id, {
      onSuccess: () => navigate(inboxPath, { replace: true }),
    });
  };

  return (
    <Container size="lg" py="md">
      <PageHeader
        above={
          <Anchor component={Link} to={inboxPath} size="sm" c="dimmed">
            <Group gap={4}>
              <IconArrowLeft size={14} />
              Back to responses
            </Group>
          </Anchor>
        }
        title={`Response from ${displayName}`}
        description={`${response.form_title} · submitted ${formatRelative(response.submitted_at)}`}
        actions={<DeleteResponseButton onConfirm={handleDelete} loading={remove.isPending} />}
      />

      <Grid gap="md">
        <Grid.Col span={{ base: 12, md: 7 }}>
          <Card padding="lg">
            <Title order={4} mb="md">
              Answers
            </Title>
            {response.answers.length === 0 ? (
              <Text size="sm" c="dimmed">
                The respondent did not answer any question.
              </Text>
            ) : (
              <Stack gap="md">
                {response.answers.map((answer, idx) => (
                  <Stack key={answer.question_id} gap="md">
                    {idx > 0 ? <Divider /> : null}
                    <AnswerItem answer={answer} ratingMax={response.rating_max} />
                  </Stack>
                ))}
              </Stack>
            )}
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 5 }}>
          <Stack gap="md">
            <Card padding="lg">
              <Group gap="md" wrap="nowrap">
                <Avatar size="lg" radius="xl" color={response.respondent_name ? 'indigo' : 'gray'}>
                  {(response.respondent_name?.trim()[0] ?? '?').toUpperCase()}
                </Avatar>
                <Stack gap={2} miw={0}>
                  <Text fw={600} truncate="end">
                    {displayName}
                  </Text>
                  {response.respondent_email ? (
                    <Anchor href={`mailto:${response.respondent_email}`} size="sm" truncate="end">
                      <Group gap={4} wrap="nowrap">
                        <IconMail size={14} />
                        {response.respondent_email}
                      </Group>
                    </Anchor>
                  ) : (
                    <Text size="sm" c="dimmed">
                      No contact details
                    </Text>
                  )}
                </Stack>
              </Group>
              <Divider my="md" />
              <Stack gap="xs">
                <Group justify="space-between">
                  <Group gap={6}>
                    <IconCalendar size={16} color="var(--mantine-color-dimmed)" aria-hidden />
                    <Text size="sm" c="dimmed">
                      Submitted
                    </Text>
                  </Group>
                  <Text size="sm">{formatDateTime(response.submitted_at)}</Text>
                </Group>
                <Group justify="space-between">
                  <Text size="sm" c="dimmed">
                    Source
                  </Text>
                  <SourceBadge source={response.source} />
                </Group>
              </Stack>
            </Card>

            <SentimentPanel
              sentiment={response.sentiment}
              onRetry={() => analyze.mutate(response.id)}
              retrying={analyze.isPending}
              pendingSince={pendingSince(response)}
            />
          </Stack>
        </Grid.Col>
      </Grid>
    </Container>
  );
}
