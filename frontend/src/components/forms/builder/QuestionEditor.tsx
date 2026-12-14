import { Alert, Group, Select, Stack, Switch, Textarea, TextInput } from '@mantine/core';
import { IconInfoCircle } from '@tabler/icons-react';
import { MAX_RATING_SCALE, MIN_RATING_SCALE, QUESTION_TYPE_OPTIONS } from '../../../lib/constants';
import { QUESTION_TYPES, type QuestionType } from '../../../types';
import { ChoicesEditor } from './ChoicesEditor';
import { changeQuestionType, isChoiceType, LIMITS, type DraftErrors, type DraftQuestion } from './draft';

export interface QuestionEditorProps {
  question: DraftQuestion;
  errors: DraftErrors;
  onChange: (question: DraftQuestion) => void;
}

const SCALE_OPTIONS = Array.from({ length: MAX_RATING_SCALE - MIN_RATING_SCALE + 1 }, (_, i) => {
  const value = String(MIN_RATING_SCALE + i);
  return { value, label: `1 – ${value} stars` };
});

function isQuestionType(value: string | null): value is QuestionType {
  return value !== null && (QUESTION_TYPES as readonly string[]).includes(value);
}

/** Per-type settings editor for one question. */
export function QuestionEditor({ question, errors, onChange }: QuestionEditorProps) {
  const err = (field: string): string | undefined => errors[`${question.key}.${field}`];
  const patch = (values: Partial<DraftQuestion>) => onChange({ ...question, ...values });

  return (
    <Stack gap="sm">
      <Group grow align="flex-start" wrap="wrap" gap="sm">
        <Select
          label="Type"
          data={QUESTION_TYPE_OPTIONS}
          value={question.type}
          allowDeselect={false}
          miw={180}
          description={question.id !== undefined ? 'Type changes are only allowed before responses arrive' : undefined}
          onChange={(value) => {
            if (isQuestionType(value)) onChange(changeQuestionType(question, value));
          }}
        />
        {question.type === 'rating' ? (
          <Select
            label="Scale"
            data={SCALE_OPTIONS}
            value={String(question.scale_max)}
            allowDeselect={false}
            miw={140}
            error={err('scale_max')}
            onChange={(value) => {
              if (value) patch({ scale_max: Number(value) });
            }}
          />
        ) : null}
      </Group>

      <TextInput
        label="Question"
        placeholder="What would you like to ask?"
        required
        maxLength={LIMITS.label}
        value={question.label}
        error={err('label')}
        onChange={(event) => patch({ label: event.currentTarget.value })}
      />
      <Textarea
        label="Help text"
        placeholder="Optional hint shown under the question"
        autosize
        minRows={1}
        maxRows={3}
        maxLength={LIMITS.helpText}
        value={question.help_text}
        error={err('help_text')}
        onChange={(event) => patch({ help_text: event.currentTarget.value })}
      />

      {question.type === 'nps' ? (
        <Alert variant="light" color="grape" icon={<IconInfoCircle size={16} />} p="xs">
          NPS questions always use a 0–10 scale (0 = not at all likely, 10 = extremely likely).
        </Alert>
      ) : null}

      {isChoiceType(question.type) ? (
        <ChoicesEditor
          choices={question.choices}
          multiple={question.type === 'multiple_choice'}
          error={err('choices')}
          onChange={(choices) => patch({ choices })}
        />
      ) : null}

      <Switch
        label="Required"
        description="Respondents must answer before submitting"
        checked={question.is_required}
        onChange={(event) => patch({ is_required: event.currentTarget.checked })}
      />
    </Stack>
  );
}

export default QuestionEditor;
