import { useId } from 'react';
import { Box, Checkbox, Group, Radio, Rating, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { DEFAULT_RATING_SCALE } from '../../lib/constants';
import type { QuestionOut } from '../../types';
import { NpsInput } from './NpsInput';
import { LONG_TEXT_MAX, SHORT_TEXT_MAX, type AnswerValue } from './validation';

export interface QuestionFieldProps {
  question: QuestionOut;
  /** 1-based number shown before the label. */
  index: number;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue) => void;
  error?: string;
}

/** Renders one public-form question with the input appropriate to its type. */
export function QuestionField({ question, index, value, onChange, error }: QuestionFieldProps) {
  const baseId = useId();
  const labelId = `${baseId}-label`;
  const helpId = `${baseId}-help`;
  const errorId = `${baseId}-error`;
  const describedBy = [question.help_text ? helpId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;

  const textValue = typeof value === 'string' ? value : '';
  const numberValue = typeof value === 'number' ? value : null;
  const choicesValue = Array.isArray(value) ? value : [];

  let control;
  switch (question.type) {
    case 'rating': {
      const max = question.scale_max ?? DEFAULT_RATING_SCALE;
      control = (
        <Group gap="md" wrap="wrap" role="group" aria-labelledby={labelId} aria-describedby={describedBy}>
          <Rating
            count={max}
            value={numberValue ?? 0}
            onChange={(next) => onChange(next > 0 ? next : null)}
            size={max > 7 ? 'lg' : 'xl'}
            color="yellow"
            getSymbolLabel={(i) => `${i + 1} out of ${max}`}
            name={`question-${question.id}`}
          />
          <Text size="sm" c="dimmed" aria-live="polite">
            {numberValue ? `${numberValue} / ${max}` : `Tap a star (1–${max})`}
          </Text>
        </Group>
      );
      break;
    }
    case 'nps':
      control = (
        <NpsInput
          value={numberValue}
          onChange={onChange}
          labelledBy={labelId}
          describedBy={describedBy}
          invalid={Boolean(error)}
        />
      );
      break;
    case 'short_text':
      control = (
        <TextInput
          value={textValue}
          onChange={(e) => onChange(e.currentTarget.value)}
          maxLength={SHORT_TEXT_MAX}
          placeholder="Your answer"
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          error={Boolean(error)}
          size="md"
        />
      );
      break;
    case 'long_text':
      control = (
        <Stack gap={4}>
          <Textarea
            value={textValue}
            onChange={(e) => onChange(e.currentTarget.value)}
            maxLength={LONG_TEXT_MAX}
            autosize
            minRows={4}
            maxRows={12}
            placeholder="Tell us more…"
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            error={Boolean(error)}
            size="md"
          />
          <Text size="xs" c={textValue.length > LONG_TEXT_MAX * 0.9 ? 'orange' : 'dimmed'} ta="right">
            {textValue.length} / {LONG_TEXT_MAX}
          </Text>
        </Stack>
      );
      break;
    case 'single_choice':
      control = (
        <Radio.Group
          value={textValue || null}
          onChange={(next) => onChange(next)}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
        >
          <Stack gap="sm" mt={4}>
            {(question.choices ?? []).map((choice) => (
              <Radio key={choice} value={choice} label={choice} />
            ))}
          </Stack>
        </Radio.Group>
      );
      break;
    case 'multiple_choice':
      control = (
        <Checkbox.Group
          value={choicesValue}
          onChange={(next) => onChange(next)}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
        >
          <Stack gap="sm" mt={4}>
            {(question.choices ?? []).map((choice) => (
              <Checkbox key={choice} value={choice} label={choice} />
            ))}
          </Stack>
        </Checkbox.Group>
      );
      break;
    default:
      control = null;
  }

  return (
    <Box component="section" aria-labelledby={labelId}>
      <Stack gap="xs">
        <Stack gap={2}>
          <Text id={labelId} fw={600} size="md">
            <Text span c="indigo" fw={700} mr={6}>
              {index}.
            </Text>
            {question.label}
            {question.is_required ? (
              <Text span c="red" ml={4} aria-label="required">
                *
              </Text>
            ) : null}
          </Text>
          {question.help_text ? (
            <Text id={helpId} size="sm" c="dimmed">
              {question.help_text}
            </Text>
          ) : null}
          {question.type === 'multiple_choice' ? (
            <Text size="xs" c="dimmed">
              Select all that apply
            </Text>
          ) : null}
        </Stack>
        {control}
        {error ? (
          <Text id={errorId} size="sm" c="red" role="alert">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Box>
  );
}

export default QuestionField;
