import { Button, Group, Modal, Stack, Text } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';

export interface ConfirmRemoveQuestionsModalProps {
  opened: boolean;
  /** Number of existing (already answered or answerable) questions being removed. */
  count: number;
  loading?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

/** Asks before saving a form edit that removes existing questions, which deletes their answers. */
export function ConfirmRemoveQuestionsModal({
  opened,
  count,
  loading = false,
  onClose,
  onConfirm,
}: ConfirmRemoveQuestionsModalProps) {
  return (
    <Modal opened={opened} onClose={onClose} title="Remove questions?" centered radius="md">
      <Stack gap="md">
        <Text size="sm">
          Removing {count} question{count === 1 ? '' : 's'} will permanently delete {count === 1 ? 'its' : 'their'}{' '}
          answers. Continue?
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={loading}>
            Keep editing
          </Button>
          <Button color="red" leftSection={<IconAlertTriangle size={16} />} onClick={onConfirm} loading={loading}>
            Remove and save
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export default ConfirmRemoveQuestionsModal;
