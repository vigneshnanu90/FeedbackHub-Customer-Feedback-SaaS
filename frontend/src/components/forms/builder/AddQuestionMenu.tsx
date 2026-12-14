import { Button, Group, Menu, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { QUESTION_TYPE_META } from '../../../lib/constants';
import { QUESTION_TYPES, type QuestionType } from '../../../types';

export interface AddQuestionMenuProps {
  onAdd: (type: QuestionType) => void;
  disabled?: boolean;
  fullWidth?: boolean;
}

export function AddQuestionMenu({ onAdd, disabled = false, fullWidth = false }: AddQuestionMenuProps) {
  return (
    <Menu position="bottom-start" shadow="md" width={300} withinPortal>
      <Menu.Target>
        <Button
          variant="light"
          leftSection={<IconPlus size={16} />}
          disabled={disabled}
          fullWidth={fullWidth}
          size="md"
        >
          Add question
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>Question type</Menu.Label>
        {QUESTION_TYPES.map((type) => {
          const meta = QUESTION_TYPE_META[type];
          const TypeIcon = meta.icon;
          return (
            <Menu.Item key={type} onClick={() => onAdd(type)}>
              <Group gap="sm" wrap="nowrap">
                <ThemeIcon variant="light" color={meta.color} radius="md">
                  <TypeIcon size={16} />
                </ThemeIcon>
                <Stack gap={0}>
                  <Text size="sm" fw={600}>
                    {meta.label}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {meta.description}
                  </Text>
                </Stack>
              </Group>
            </Menu.Item>
          );
        })}
      </Menu.Dropdown>
    </Menu>
  );
}

export default AddQuestionMenu;
