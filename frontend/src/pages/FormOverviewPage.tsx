import { useState } from 'react';
import { ActionIcon, Button, Container, Grid, Group, Menu, Stack, Switch, Text } from '@mantine/core';
import {
  IconArrowLeft,
  IconCopy,
  IconDotsVertical,
  IconExternalLink,
  IconMessageDots,
  IconPencil,
  IconTrash,
} from '@tabler/icons-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingState } from '../components/common/LoadingState';
import { PageHeader } from '../components/common/PageHeader';
import { ConfirmDeleteModal } from '../components/forms/ConfirmDeleteModal';
import { FormStatusBadge } from '../components/forms/FormStatusBadge';
import { QuestionSummaryList } from '../components/forms/QuestionSummaryList';
import { QuickStats } from '../components/forms/QuickStats';
import { RecentResponses } from '../components/forms/RecentResponses';
import { SharePanel } from '../components/sharing/SharePanel';
import {
  useDeleteForm,
  useDuplicateForm,
  useFormDetail,
  useFormStats,
  useRecentResponses,
  useSetFormStatus,
} from '../hooks/useForms';
import { formatDate } from '../lib/format';
import { getErrorMessage, getErrorStatus } from '../services/api';
import type { FormOut } from '../types';

const RECENT_LIMIT = 5;

function FormOverview({ form }: { form: FormOut }) {
  const navigate = useNavigate();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const setStatus = useSetFormStatus();
  const duplicate = useDuplicateForm();
  const remove = useDeleteForm();
  // Shares its cache entry with <RecentResponses>, so this adds no extra request.
  const recent = useRecentResponses(form.id, RECENT_LIMIT);
  const stats = useFormStats(form.id);

  const handleDelete = () =>
    remove.mutate(form.id, {
      onSuccess: () => navigate('/forms', { replace: true }),
    });

  return (
    <>
      <PageHeader
        above={
          <Button
            component={Link}
            to="/forms"
            variant="subtle"
            color="gray"
            size="compact-sm"
            leftSection={<IconArrowLeft size={14} />}
            w="fit-content"
          >
            All forms
          </Button>
        }
        title={
          <Group gap="sm" wrap="wrap">
            <span>{form.title}</span>
            <FormStatusBadge isActive={form.is_active} size="md" />
          </Group>
        }
        description={
          <>
            {form.description ? `${form.description} · ` : ''}Created {formatDate(form.created_at)} · Updated{' '}
            {formatDate(form.updated_at)}
          </>
        }
        actions={
          <>
            <Switch
              label="Accepting responses"
              checked={form.is_active}
              disabled={setStatus.isPending}
              onChange={(event) => setStatus.mutate({ formId: form.id, isActive: event.currentTarget.checked })}
            />
            <Button component={Link} to={`/forms/${form.id}/edit`} variant="default" leftSection={<IconPencil size={16} />}>
              Edit
            </Button>
            <Button
              component={Link}
              to={`/forms/${form.id}/responses`}
              variant="gradient"
              leftSection={<IconMessageDots size={16} />}
            >
              View responses
            </Button>
            <Menu position="bottom-end" shadow="md" width={210} withinPortal>
              <Menu.Target>
                <ActionIcon variant="default" size="lg" aria-label="More form actions">
                  <IconDotsVertical size={18} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item
                  leftSection={<IconExternalLink size={16} />}
                  component="a"
                  href={form.public_url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open public form
                </Menu.Item>
                <Menu.Item
                  leftSection={<IconCopy size={16} />}
                  disabled={duplicate.isPending}
                  onClick={() => duplicate.mutate(form.id, { onSuccess: (copy) => navigate(`/forms/${copy.id}`) })}
                >
                  Duplicate
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={() => setDeleteOpen(true)}>
                  Delete form
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </>
        }
      />

      <Grid gap="lg" align="flex-start">
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Stack gap="lg">
            <QuickStats totalResponses={recent.data?.total} stats={stats.data} loading={recent.isLoading || stats.isLoading} />
            <RecentResponses formId={form.id} publicUrl={form.public_url} limit={RECENT_LIMIT} />
            <QuestionSummaryList questions={form.questions} />
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Stack gap="lg">
            <SharePanel formId={form.id} formTitle={form.title} isActive={form.is_active} />
            <Button
              component="a"
              href={form.public_url}
              target="_blank"
              rel="noopener noreferrer"
              variant="subtle"
              leftSection={<IconExternalLink size={16} />}
            >
              Open public form
            </Button>
            <Text size="xs" c="dimmed" ta="center">
              Slug: {form.slug}
            </Text>
          </Stack>
        </Grid.Col>
      </Grid>

      <ConfirmDeleteModal
        opened={deleteOpen}
        formTitle={form.title}
        responseCount={recent.data?.total}
        loading={remove.isPending}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
      />
    </>
  );
}

export default function FormOverviewPage() {
  const { formId: rawId } = useParams<{ formId: string }>();
  const parsed = Number(rawId);
  const formId = Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  const { data, isLoading, isError, error, refetch } = useFormDetail(formId);

  let content;
  if (formId === null || getErrorStatus(error) === 404) {
    content = (
      <EmptyState
        title="Form not found"
        description="This form doesn't exist or you don't have access to it."
        action={
          <Button component={Link} to="/forms" variant="light">
            Back to forms
          </Button>
        }
      />
    );
  } else if (isLoading) {
    content = <LoadingState message="Loading form…" />;
  } else if (isError || !data) {
    content = <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />;
  } else {
    content = <FormOverview form={data} />;
  }

  return (
    <Container size="xl" py="md">
      {content}
    </Container>
  );
}
