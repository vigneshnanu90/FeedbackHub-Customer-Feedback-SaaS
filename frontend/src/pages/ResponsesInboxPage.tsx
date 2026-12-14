import { useMemo } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Anchor, Badge, Button, Container, Group, Pagination, Skeleton, Stack, Text } from '@mantine/core';
import { IconArrowLeft, IconInbox, IconSparkles } from '@tabler/icons-react';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { PageHeader } from '../components/common/PageHeader';
import { ResponseCard } from '../components/responses/ResponseCard';
import { ResponseFilters } from '../components/responses/ResponseFilters';
import {
  countActiveFilters,
  inboxFiltersToListParams,
  inboxFiltersToSearchParams,
  parseInboxFilters,
  type InboxFilters,
} from '../components/responses/utils';
import { useAnalyzePending, useInboxForm, useResponsesList } from '../hooks/useResponses';
import { DEFAULT_PAGE_SIZE } from '../lib/constants';
import { formatNumber } from '../lib/format';
import { getErrorMessage } from '../services/api';

function InboxSkeleton() {
  return (
    <Stack gap="sm" aria-busy="true" aria-label="Loading responses">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} h={132} radius="md" />
      ))}
    </Stack>
  );
}

export default function ResponsesInboxPage() {
  const { formId: formIdParam } = useParams<{ formId: string }>();
  const formId = Number(formIdParam);
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo(() => parseInboxFilters(searchParams), [searchParams]);
  const listParams = useMemo(() => inboxFiltersToListParams(filters, DEFAULT_PAGE_SIZE), [filters]);

  const formQuery = useInboxForm(formId);
  const listQuery = useResponsesList(formId, listParams);
  const analyzePending = useAnalyzePending(formId);

  const updateFilters = (patch: Partial<InboxFilters>) => {
    const next: InboxFilters = { ...filters, ...patch, page: patch.page ?? 1 };
    setSearchParams(inboxFiltersToSearchParams(next), { replace: true });
  };

  const resetFilters = () => setSearchParams(new URLSearchParams(), { replace: true });

  const data = listQuery.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;
  const activeFilters = countActiveFilters(filters);
  const pendingCount = data?.items.filter((item) => item.sentiment?.status === 'pending').length ?? 0;

  let body;
  if (listQuery.isLoading) {
    body = <InboxSkeleton />;
  } else if (listQuery.isError) {
    body = <ErrorState message={getErrorMessage(listQuery.error)} onRetry={() => void listQuery.refetch()} />;
  } else if (!data || data.items.length === 0) {
    body =
      activeFilters > 0 ? (
        <EmptyState
          icon={IconInbox}
          title="No matching responses"
          description="Try widening the date range or clearing some filters."
          action={
            <Button variant="light" onClick={resetFilters}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={IconInbox}
          title="No responses yet"
          description="Share your form link or QR code — new feedback shows up here with AI sentiment."
          action={
            <Button component={Link} to={`/forms/${formId}`} variant="light">
              Share this form
            </Button>
          }
        />
      );
  } else {
    body = (
      <Stack gap="sm">
        {data.items.map((response) => (
          <ResponseCard key={response.id} response={response} />
        ))}
        {totalPages > 1 ? (
          <Group justify="center" mt="md">
            <Pagination
              total={totalPages}
              value={filters.page}
              onChange={(page) => {
                updateFilters({ page });
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              aria-label="Responses pages"
            />
          </Group>
        ) : null}
      </Stack>
    );
  }

  return (
    <Container size="lg" py="md">
      <PageHeader
        above={
          <Anchor component={Link} to={`/forms/${formId}`} size="sm" c="dimmed">
            <Group gap={4}>
              <IconArrowLeft size={14} />
              Back to form
            </Group>
          </Anchor>
        }
        title={
          formQuery.data ? (
            `Responses · ${formQuery.data.title}`
          ) : formQuery.isLoading ? (
            <Skeleton h={30} w={280} />
          ) : (
            'Responses'
          )
        }
        description={
          data ? (
            <Group gap="xs" component="span">
              <Text span size="sm" c="dimmed">
                {formatNumber(data.total)} {data.total === 1 ? 'response' : 'responses'}
                {activeFilters > 0 ? ' match your filters' : ''}
              </Text>
              {pendingCount > 0 ? (
                <Badge size="sm" variant="light" color="indigo">
                  {pendingCount} analyzing
                </Badge>
              ) : null}
            </Group>
          ) : (
            'All feedback collected by this form'
          )
        }
        actions={
          <Button
            variant="gradient"
            gradient={{ from: 'indigo', to: 'violet', deg: 135 }}
            leftSection={<IconSparkles size={16} />}
            onClick={() => analyzePending.mutate()}
            loading={analyzePending.isPending}
          >
            Analyze pending
          </Button>
        }
      />
      <ResponseFilters filters={filters} onChange={updateFilters} onReset={resetFilters} />
      {body}
    </Container>
  );
}
