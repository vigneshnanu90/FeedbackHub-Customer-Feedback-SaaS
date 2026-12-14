import { useState } from 'react';
import { Button, Container } from '@mantine/core';
import { Link, useParams } from 'react-router-dom';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingState } from '../components/common/LoadingState';
import { draftFromForm, emptyDraft } from '../components/forms/builder/draft';
import { FormBuilder } from '../components/forms/builder/FormBuilder';
import { useFormDetail } from '../hooks/useForms';
import { getErrorMessage, getErrorStatus } from '../services/api';
import type { FormOut } from '../types';

function parseFormId(raw: string | undefined): number | null {
  if (!raw) return null;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function NewFormBuilder() {
  const [initial] = useState(emptyDraft);
  return <FormBuilder initialDraft={initial} formId={null} />;
}

function EditFormBuilder({ form }: { form: FormOut }) {
  // Build the draft once per mounted form so background refetches don't clobber edits.
  const [initial] = useState(() => draftFromForm(form));
  return <FormBuilder initialDraft={initial} formId={form.id} />;
}

function EditFormLoader({ formId }: { formId: number }) {
  const { data, isLoading, isError, error, refetch } = useFormDetail(formId);
  if (isLoading) return <LoadingState message="Loading form…" />;
  if (isError || !data) {
    if (getErrorStatus(error) === 404) {
      return (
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
    }
    return <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />;
  }
  return <EditFormBuilder key={data.id} form={data} />;
}

export default function FormBuilderPage() {
  const { formId: rawId } = useParams<{ formId: string }>();
  const formId = parseFormId(rawId);
  const isEdit = rawId !== undefined;

  return (
    <Container size="xl" py="md">
      {!isEdit ? (
        <NewFormBuilder />
      ) : formId === null ? (
        <EmptyState
          title="Form not found"
          description="That link doesn't look right."
          action={
            <Button component={Link} to="/forms" variant="light">
              Back to forms
            </Button>
          }
        />
      ) : (
        <EditFormLoader formId={formId} />
      )}
    </Container>
  );
}
