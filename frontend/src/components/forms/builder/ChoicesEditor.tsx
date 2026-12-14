import { ActionIcon, Button, Group, Input, Stack, TextInput } from '@mantine/core';
import { IconCircle, IconPlus, IconSquare, IconX } from '@tabler/icons-react';
import { MAX_CHOICES, MIN_CHOICES } from '../../../lib/constants';
import { LIMITS } from './draft';

export interface ChoicesEditorProps {
  choices: string[];
  multiple: boolean;
  error?: string;
  onChange: (choices: string[]) => void;
}

export function ChoicesEditor({ choices, multiple, error, onChange }: ChoicesEditorProps) {
  const Marker = multiple ? IconSquare : IconCircle;

  const update = (index: number, value: string) => onChange(choices.map((c, i) => (i === index ? value : c)));
  const remove = (index: number) => onChange(choices.filter((_, i) => i !== index));
  const add = () => onChange([...choices, `Option ${choices.length + 1}`]);

  return (
    <Input.Wrapper
      label="Options"
      description={`${MIN_CHOICES}–${MAX_CHOICES} unique options`}
      error={error}
      required
    >
      <Stack gap={6} mt={6}>
        {choices.map((choice, index) => (
          <Group key={index} gap="xs" wrap="nowrap">
            <Marker size={16} color="var(--mantine-color-gray-5)" aria-hidden />
            <TextInput
              flex={1}
              aria-label={`Option ${index + 1}`}
              placeholder={`Option ${index + 1}`}
              value={choice}
              maxLength={LIMITS.choice}
              onChange={(event) => update(index, event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (choices.length < MAX_CHOICES) add();
                }
              }}
            />
            <ActionIcon
              variant="subtle"
              color="gray"
              aria-label={`Remove option ${index + 1}`}
              onClick={() => remove(index)}
              disabled={choices.length <= MIN_CHOICES}
            >
              <IconX size={16} />
            </ActionIcon>
          </Group>
        ))}
        <Group>
          <Button
            variant="subtle"
            size="xs"
            leftSection={<IconPlus size={14} />}
            onClick={add}
            disabled={choices.length >= MAX_CHOICES}
          >
            Add option
          </Button>
        </Group>
      </Stack>
    </Input.Wrapper>
  );
}

export default ChoicesEditor;
