import { Badge, Group, Rating, Stack, Text, ThemeIcon } from '@mantine/core';
import { QUESTION_TYPE_META } from '../../lib/constants';
import type { AnswerOut } from '../../types';
import { NpsBadge } from './NpsBadge';
import classes from './responses.module.css';

export interface AnswerItemProps {
  answer: AnswerOut;
  /** Scale used to draw rating answers (the response's rating_max, default 5). */
  ratingMax?: number | null;
}

function AnswerValue({ answer, ratingMax }: AnswerItemProps) {
  const empty = (
    <Text size="sm" c="dimmed" fs="italic">
      No answer
    </Text>
  );
  switch (answer.question_type) {
    case 'rating': {
      if (answer.value_number === null) return empty;
      const max = Math.max(answer.scale_max ?? ratingMax ?? 5, answer.value_number);
      return (
        <Group gap="xs">
          <Rating value={answer.value_number} count={max} readOnly aria-label={`${answer.value_number} of ${max}`} />
          <Text size="sm" fw={600}>
            {answer.value_number}/{max}
          </Text>
        </Group>
      );
    }
    case 'nps':
      return answer.value_number === null ? empty : <NpsBadge score={answer.value_number} size="lg" withCategory />;
    case 'single_choice':
      return answer.value_text ? (
        <Badge variant="light" color="teal" size="lg" tt="none">
          {answer.value_text}
        </Badge>
      ) : (
        empty
      );
    case 'multiple_choice':
      return answer.value_choices && answer.value_choices.length > 0 ? (
        <Group gap={6}>
          {answer.value_choices.map((choice) => (
            <Badge key={choice} variant="light" color="orange" size="lg" tt="none">
              {choice}
            </Badge>
          ))}
        </Group>
      ) : (
        empty
      );
    default:
      return answer.value_text ? (
        <Text size="sm" className={classes.preWrap}>
          {answer.value_text}
        </Text>
      ) : (
        empty
      );
  }
}

/** One question + answer row on the response detail page. */
export function AnswerItem({ answer, ratingMax }: AnswerItemProps) {
  const meta = QUESTION_TYPE_META[answer.question_type];
  const TypeIcon = meta.icon;
  return (
    <Group align="flex-start" wrap="nowrap" gap="md">
      <ThemeIcon variant="light" color={meta.color} radius="md" size="lg" aria-hidden>
        <TypeIcon size={18} />
      </ThemeIcon>
      <Stack gap={6} miw={0} flex={1}>
        <Text size="sm" fw={600} c="dark.6">
          {answer.question_label}
        </Text>
        <AnswerValue answer={answer} ratingMax={ratingMax} />
      </Stack>
    </Group>
  );
}

export default AnswerItem;
