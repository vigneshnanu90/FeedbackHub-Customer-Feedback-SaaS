import {
  Box,
  Button,
  Card,
  Checkbox,
  Group,
  Radio,
  Rating,
  SegmentedControl,
  Stack,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { IconEye } from '@tabler/icons-react';
import type { DraftForm, DraftQuestion } from './draft';
import classes from './FormBuilder.module.css';

export interface FormPreviewProps {
  draft: DraftForm;
}

const NPS_VALUES = Array.from({ length: 11 }, (_, i) => String(i));

function QuestionLabel({ question, index }: { question: DraftQuestion; index: number }) {
  return (
    <Stack gap={2}>
      <Text fw={600} size="sm">
        {index + 1}. {question.label.trim() || 'Untitled question'}
        {question.is_required ? (
          <Text span c="red" ml={4} aria-hidden>
            *
          </Text>
        ) : null}
      </Text>
      {question.help_text.trim() ? (
        <Text size="xs" c="dimmed">
          {question.help_text}
        </Text>
      ) : null}
    </Stack>
  );
}

function choiceOptions(question: DraftQuestion): { value: string; label: string }[] {
  return question.choices.map((c, i) => ({ value: String(i), label: c.trim() || `Option ${i + 1}` }));
}

function PreviewInput({ question }: { question: DraftQuestion }) {
  const label = question.label.trim() || 'Untitled question';
  switch (question.type) {
    case 'rating':
      return <Rating count={question.scale_max} size="lg" aria-label={label} />;
    case 'nps':
      return (
        <Stack gap={4}>
          <SegmentedControl data={NPS_VALUES} fullWidth size="xs" aria-label={label} defaultValue="" />
          <Group justify="space-between">
            <Text size="xs" c="dimmed">
              Not at all likely
            </Text>
            <Text size="xs" c="dimmed">
              Extremely likely
            </Text>
          </Group>
        </Stack>
      );
    case 'short_text':
      return <TextInput placeholder="Your answer" aria-label={label} />;
    case 'long_text':
      return <Textarea placeholder="Your answer" autosize minRows={3} aria-label={label} />;
    case 'single_choice':
      return (
        <Radio.Group aria-label={label}>
          <Stack gap="xs">
            {choiceOptions(question).map((option) => (
              <Radio key={option.value} value={option.value} label={option.label} />
            ))}
          </Stack>
        </Radio.Group>
      );
    case 'multiple_choice':
      return (
        <Checkbox.Group aria-label={label}>
          <Stack gap="xs">
            {choiceOptions(question).map((option) => (
              <Checkbox key={option.value} value={option.value} label={option.label} />
            ))}
          </Stack>
        </Checkbox.Group>
      );
  }
}

/** Live, interactive (non-submitting) preview of the form as respondents will see it. */
export function FormPreview({ draft }: FormPreviewProps) {
  return (
    <Card padding={0} className={classes.preview}>
      <Group gap={6} px="md" py="xs" c="dimmed">
        <IconEye size={14} />
        <Text size="xs" fw={600} tt="uppercase">
          Live preview
        </Text>
      </Group>
      <Box px={{ base: 'md', sm: 'lg' }} pb="lg">
        <Card radius="lg" shadow="sm" padding="lg">
          <Stack gap="lg">
            <Stack gap={4}>
              <Title order={3}>{draft.title.trim() || 'Untitled form'}</Title>
              {draft.description.trim() ? (
                <Text size="sm" c="dimmed">
                  {draft.description}
                </Text>
              ) : null}
            </Stack>
            {draft.questions.map((question, index) => (
              <Stack key={question.key} gap="xs">
                <QuestionLabel question={question} index={index} />
                <PreviewInput question={question} />
              </Stack>
            ))}
            {draft.questions.length === 0 ? (
              <Text size="sm" c="dimmed" ta="center">
                Add a question to see it here.
              </Text>
            ) : null}
            <Button variant="gradient" fullWidth size="md" tabIndex={-1} aria-disabled>
              Submit feedback
            </Button>
          </Stack>
        </Card>
        <Text size="xs" c="dimmed" ta="center" mt="sm">
          After submitting: “{draft.thank_you_message.trim() || 'Thanks for your feedback!'}”
        </Text>
      </Box>
    </Card>
  );
}

export default FormPreview;
