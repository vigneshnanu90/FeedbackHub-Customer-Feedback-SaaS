import { Badge, Card, Group, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { QUESTION_TYPE_META } from '../../lib/constants';
import type { QuestionOut } from '../../types';

export interface QuestionSummaryListProps {
  questions: QuestionOut[];
}

function describe(question: QuestionOut): string {
  if (question.type === 'rating') return `1–${question.scale_max ?? 5} stars`;
  if (question.type === 'nps') return '0–10 scale';
  if (question.choices) return `${question.choices.length} options`;
  return QUESTION_TYPE_META[question.type].label;
}

/** Compact read-only list of a form's questions. */
export function QuestionSummaryList({ questions }: QuestionSummaryListProps) {
  const sorted = [...questions].sort((a, b) => a.position - b.position);
  return (
    <Card>
      <Title order={4} mb="sm">
        Questions ({questions.length})
      </Title>
      <Stack gap="xs">
        {sorted.map((question, index) => {
          const meta = QUESTION_TYPE_META[question.type];
          const TypeIcon = meta.icon;
          return (
            <Group key={question.id} gap="sm" wrap="nowrap" align="flex-start">
              <ThemeIcon variant="light" color={meta.color} radius="md" size="md">
                <TypeIcon size={16} />
              </ThemeIcon>
              <Stack gap={0} miw={0} flex={1}>
                <Text size="sm" fw={500}>
                  {index + 1}. {question.label}
                </Text>
                <Group gap={6}>
                  <Text size="xs" c="dimmed">
                    {meta.label} · {describe(question)}
                  </Text>
                  {question.is_required ? (
                    <Badge size="xs" variant="light">
                      Required
                    </Badge>
                  ) : null}
                </Group>
              </Stack>
            </Group>
          );
        })}
      </Stack>
    </Card>
  );
}

export default QuestionSummaryList;
