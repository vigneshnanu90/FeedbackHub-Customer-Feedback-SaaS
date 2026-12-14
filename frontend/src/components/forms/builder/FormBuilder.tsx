import { useEffect, useMemo, useState } from 'react';
import { Badge, Box, Button, Grid, Group, SegmentedControl, Stack, Text, Title } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconArrowLeft, IconDeviceFloppy, IconEye, IconPencil } from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router-dom';
import { PageHeader } from '../../common/PageHeader';
import { useCreateForm, useUpdateForm } from '../../../hooks/useForms';
import { MAX_QUESTIONS } from '../../../lib/constants';
import type { QuestionType } from '../../../types';
import { AddQuestionMenu } from './AddQuestionMenu';
import { ConfirmRemoveQuestionsModal } from './ConfirmRemoveQuestionsModal';
import {
  createQuestion,
  draftToPayload,
  duplicateQuestion,
  questionHasErrors,
  removedQuestionIds,
  validateDraft,
  type DraftErrors,
  type DraftForm,
  type DraftQuestion,
} from './draft';
import { FormPreview } from './FormPreview';
import { FormSettingsCard } from './FormSettingsCard';
import { QuestionList } from './QuestionList';
import classes from './FormBuilder.module.css';

export interface FormBuilderProps {
  /** Starting state (empty draft for /forms/new, server form for edit). */
  initialDraft: DraftForm;
  /** Existing form id when editing; null when creating. */
  formId: number | null;
}

type MobileView = 'edit' | 'preview';

const NO_ERRORS: DraftErrors = {};

/** Serialize the draft without local keys so reordering/editing back to the original reads as clean. */
function snapshot(draft: DraftForm): string {
  return JSON.stringify(draftToPayload(draft));
}

export function FormBuilder({ initialDraft, formId }: FormBuilderProps) {
  const navigate = useNavigate();
  const isEdit = formId !== null;
  const createMutation = useCreateForm();
  const updateMutation = useUpdateForm(formId ?? 0);
  const saving = createMutation.isPending || updateMutation.isPending;

  const [draft, setDraft] = useState<DraftForm>(initialDraft);
  const [savedSnapshot] = useState(() => snapshot(initialDraft));
  const [expandedKey, setExpandedKey] = useState<string | null>(initialDraft.questions[0]?.key ?? null);
  const [showErrors, setShowErrors] = useState(false);
  const [mobileView, setMobileView] = useState<MobileView>('edit');
  const [justSaved, setJustSaved] = useState(false);
  const [confirmRemoveCount, setConfirmRemoveCount] = useState(0);
  const isDesktop = useMediaQuery('(min-width: 62em)', true, { getInitialValueInEffect: false });

  const allErrors = useMemo(() => validateDraft(draft), [draft]);
  const errors = showErrors ? allErrors : NO_ERRORS;
  const isDirty = useMemo(() => snapshot(draft) !== savedSnapshot, [draft, savedSnapshot]);

  // Warn before closing/reloading the tab with unsaved edits.
  useEffect(() => {
    if (!isDirty || justSaved) return undefined;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty, justSaved]);

  const updateQuestions = (updater: (questions: DraftQuestion[]) => DraftQuestion[]) =>
    setDraft((prev) => ({ ...prev, questions: updater(prev.questions) }));

  const handleAdd = (type: QuestionType) => {
    const question = createQuestion(type);
    updateQuestions((qs) => [...qs, question]);
    setExpandedKey(question.key);
  };

  const handleChangeQuestion = (question: DraftQuestion) =>
    updateQuestions((qs) => qs.map((q) => (q.key === question.key ? question : q)));

  const handleDuplicate = (key: string) => {
    const index = draft.questions.findIndex((q) => q.key === key);
    if (index < 0) return;
    const copy = duplicateQuestion(draft.questions[index]);
    updateQuestions((qs) => [...qs.slice(0, index + 1), copy, ...qs.slice(index + 1)]);
    setExpandedKey(copy.key);
  };

  const handleDelete = (key: string) => {
    updateQuestions((qs) => qs.filter((q) => q.key !== key));
    if (expandedKey === key) setExpandedKey(null);
  };

  const handleSave = async () => {
    const validation = validateDraft(draft);
    if (Object.keys(validation).length > 0) {
      setShowErrors(true);
      const firstInvalid = draft.questions.find((q) => questionHasErrors(validation, q.key));
      if (firstInvalid) setExpandedKey(firstInvalid.key);
      setMobileView('edit');
      notifications.show({
        color: 'red',
        title: 'Please fix the highlighted fields',
        message: validation.title ?? validation.questions ?? 'Some questions need attention before saving.',
      });
      return;
    }
    // Removing questions that exist on the server deletes their answers: confirm first.
    const removed = isEdit ? removedQuestionIds(initialDraft, draft) : [];
    if (removed.length > 0) {
      setConfirmRemoveCount(removed.length);
      return;
    }
    await persist();
  };

  const persist = async () => {
    const payload = draftToPayload(draft);
    try {
      const saved = isEdit ? await updateMutation.mutateAsync(payload) : await createMutation.mutateAsync(payload);
      setConfirmRemoveCount(0);
      setJustSaved(true);
      navigate(`/forms/${saved.id}`);
    } catch {
      // The mutation hook already shows an error notification.
      setConfirmRemoveCount(0);
    }
  };

  const cancelTarget = isEdit ? `/forms/${formId}` : '/forms';

  const editor = (
    <Stack gap="lg">
      <FormSettingsCard draft={draft} errors={errors} onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))} />
      <Stack gap="sm">
        <Group justify="space-between" align="flex-end">
          <div>
            <Title order={4}>Questions</Title>
            <Text size="sm" c="dimmed">
              Drag the handle to reorder. {draft.questions.length}/{MAX_QUESTIONS}
            </Text>
          </div>
        </Group>
        {errors.questions ? (
          <Text size="sm" c="red" role="alert">
            {errors.questions}
          </Text>
        ) : null}
        <QuestionList
          questions={draft.questions}
          errors={errors}
          expandedKey={expandedKey}
          onExpandedChange={setExpandedKey}
          onReorder={(questions) => setDraft((prev) => ({ ...prev, questions }))}
          onChange={handleChangeQuestion}
          onDuplicate={handleDuplicate}
          onDelete={handleDelete}
        />
        <AddQuestionMenu onAdd={handleAdd} disabled={draft.questions.length >= MAX_QUESTIONS} fullWidth />
      </Stack>
    </Stack>
  );

  const preview = (
    <Box className={classes.sticky}>
      <FormPreview draft={draft} />
    </Box>
  );

  return (
    <>
      <ConfirmRemoveQuestionsModal
        opened={confirmRemoveCount > 0}
        count={confirmRemoveCount}
        loading={saving}
        onClose={() => setConfirmRemoveCount(0)}
        onConfirm={() => void persist()}
      />
      <PageHeader
        above={
          <Button
            component={Link}
            to={cancelTarget}
            variant="subtle"
            color="gray"
            size="compact-sm"
            leftSection={<IconArrowLeft size={14} />}
            w="fit-content"
          >
            {isEdit ? 'Back to form' : 'All forms'}
          </Button>
        }
        title={
          <Group gap="sm">
            {isEdit ? 'Edit form' : 'New form'}
            {isDirty && !justSaved ? (
              <Badge variant="light" color="yellow">
                Unsaved changes
              </Badge>
            ) : null}
          </Group>
        }
        description={
          isEdit
            ? 'Changes apply to the live form as soon as you save. Existing responses are kept.'
            : 'Add questions, preview the respondent experience, then save to get a shareable link.'
        }
        actions={
          <>
            <Button variant="default" component={Link} to={cancelTarget} disabled={saving}>
              Cancel
            </Button>
            <Button
              variant="gradient"
              leftSection={<IconDeviceFloppy size={16} />}
              loading={saving}
              onClick={() => void handleSave()}
            >
              {isEdit ? 'Save changes' : 'Create form'}
            </Button>
          </>
        }
      />

      {isDesktop ? (
        <Grid gap="lg" align="flex-start">
          <Grid.Col span={7}>{editor}</Grid.Col>
          <Grid.Col span={5}>{preview}</Grid.Col>
        </Grid>
      ) : (
        <Stack gap="md">
          <SegmentedControl
            fullWidth
            value={mobileView}
            onChange={(value) => setMobileView(value === 'preview' ? 'preview' : 'edit')}
            aria-label="Switch between editor and preview"
            data={[
              {
                value: 'edit',
                label: (
                  <Group gap={6} justify="center" wrap="nowrap">
                    <IconPencil size={14} />
                    <span>Edit</span>
                  </Group>
                ),
              },
              {
                value: 'preview',
                label: (
                  <Group gap={6} justify="center" wrap="nowrap">
                    <IconEye size={14} />
                    <span>Preview</span>
                  </Group>
                ),
              },
            ]}
          />
          {mobileView === 'edit' ? editor : preview}
        </Stack>
      )}
    </>
  );
}

export default FormBuilder;
