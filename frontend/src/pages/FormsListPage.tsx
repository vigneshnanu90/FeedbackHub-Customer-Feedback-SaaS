import { useState } from 'react';
import { ActionIcon, Button, Center, Container, Group, Pagination, SimpleGrid, Skeleton, Text, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconForms, IconPlus, IconSearch, IconX } from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router-dom';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { PageHeader } from '../components/common/PageHeader';
import { ConfirmDeleteModal } from '../components/forms/ConfirmDeleteModal';
import { FormCard } from '../components/forms/FormCard';
import { useDeleteForm, useDuplicateForm, useFormsList, useSetFormStatus } from '../hooks/useForms';
import { getErrorMessage } from '../services/api';
import type { FormSummary } from '../types';

const PAGE_SIZE = 12;

export default function FormsListPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [debouncedSearch] = useDebouncedValue(search.trim(), 300);
  const [page, setPage] = useState(1);
  const [toDelete, setToDelete] = useState<FormSummary | null>(null);

  const { data, isLoading, isError, error, refetch, isFetching } = useFormsList({
    page,
    page_size: PAGE_SIZE,
    search: debouncedSearch || undefined,
  });
  const duplicate = useDuplicateForm();
  const setStatus = useSetFormStatus();
  const remove = useDeleteForm();

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const busyId =
    (duplicate.isPending ? duplicate.variables : null) ??
    (setStatus.isPending ? setStatus.variables?.formId : null) ??
    (remove.isPending ? remove.variables : null);

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const handleConfirmDelete = () => {
    if (!toDelete) return;
    remove.mutate(toDelete.id, {
      onSuccess: () => {
        setToDelete(null);
        // Step back if we just removed the last item of the last page.
        if (data && data.items.length === 1 && page > 1) setPage(page - 1);
      },
    });
  };

  const createButton = (
    <Button component={Link} to="/forms/new" variant="gradient" leftSection={<IconPlus size={16} />}>
      New form
    </Button>
  );

  let content;
  if (isLoading) {
    content = (
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="lg">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} height={230} radius="md" />
        ))}
      </SimpleGrid>
    );
  } else if (isError) {
    content = <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />;
  } else if (!data || data.items.length === 0) {
    content = debouncedSearch ? (
      <EmptyState
        icon={IconSearch}
        title="No matching forms"
        description={`Nothing matches "${debouncedSearch}". Try a different search.`}
        action={
          <Button variant="light" onClick={() => handleSearchChange('')}>
            Clear search
          </Button>
        }
      />
    ) : (
      <EmptyState
        icon={IconForms}
        title="Create your first form"
        description="Build a feedback form in minutes, share it with a link or QR code, and let AI sort the praise from the problems."
        action={
          <Button variant="gradient" leftSection={<IconPlus size={16} />} onClick={() => navigate('/forms/new')}>
            Create your first form
          </Button>
        }
      />
    );
  } else {
    content = (
      <>
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="lg">
          {data.items.map((form) => (
            <FormCard
              key={form.id}
              form={form}
              busy={busyId === form.id}
              onDuplicate={(f) => duplicate.mutate(f.id)}
              onToggleStatus={(f) => setStatus.mutate({ formId: f.id, isActive: !f.is_active })}
              onDelete={setToDelete}
            />
          ))}
        </SimpleGrid>
        {totalPages > 1 ? (
          <Center mt="xl">
            <Pagination total={totalPages} value={page} onChange={setPage} aria-label="Forms pages" />
          </Center>
        ) : null}
      </>
    );
  }

  return (
    <Container size="xl" py="md">
      <PageHeader
        title="Forms"
        description="Create, share and manage your feedback forms."
        actions={createButton}
      />

      <Group mb="lg" justify="space-between" wrap="wrap" gap="sm">
        <TextInput
          aria-label="Search forms"
          placeholder="Search forms by title…"
          leftSection={<IconSearch size={16} />}
          rightSection={
            search ? (
              <ActionIcon variant="subtle" color="gray" size="sm" aria-label="Clear search" onClick={() => handleSearchChange('')}>
                <IconX size={14} />
              </ActionIcon>
            ) : null
          }
          value={search}
          onChange={(event) => handleSearchChange(event.currentTarget.value)}
          w={{ base: '100%', sm: 360 }}
        />
        {data ? (
          <Text size="sm" c="dimmed">
            {isFetching && !isLoading ? 'Updating… ' : ''}
            {data.total} form{data.total === 1 ? '' : 's'}
          </Text>
        ) : null}
      </Group>

      {content}

      <ConfirmDeleteModal
        opened={toDelete !== null}
        formTitle={toDelete?.title ?? ''}
        responseCount={toDelete?.response_count}
        loading={remove.isPending}
        onClose={() => setToDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </Container>
  );
}
