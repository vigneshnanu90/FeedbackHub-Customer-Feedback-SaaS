import { Button, Group, Modal, Stack, Text } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';

export interface ConfirmDeleteModalProps {
  opened: boolean;
  formTitle: string;
  responseCount?: number;
  loading?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteModal({
  opened,
  formTitle,
  responseCount,
  loading = false,
  onClose,
  onConfirm,
}: ConfirmDeleteModalProps) {
  return (
    <Modal opened={opened} onClose={onClose} title="Delete form?" centered radius="md">
      <Stack gap="md">
        <Text size="sm">
          <Text span fw={600}>
            {formTitle}
          </Text>{' '}
          will be permanently deleted
          {responseCount ? `, along with ${responseCount} response${responseCount === 1 ? '' : 's'}` : ''}. Its public
          link and QR code will stop working. This cannot be undone.
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button color="red" leftSection={<IconTrash size={16} />} onClick={onConfirm} loading={loading}>
            Delete form
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export default ConfirmDeleteModal;
