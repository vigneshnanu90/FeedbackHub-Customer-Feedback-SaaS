import { Button, Group, Modal, Stack, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconTrash } from '@tabler/icons-react';

export interface DeleteResponseButtonProps {
  onConfirm: () => void;
  loading?: boolean;
}

/** Delete button with a confirmation modal. */
export function DeleteResponseButton({ onConfirm, loading = false }: DeleteResponseButtonProps) {
  const [opened, { open, close }] = useDisclosure(false);
  return (
    <>
      <Button color="red" variant="light" leftSection={<IconTrash size={16} />} onClick={open}>
        Delete
      </Button>
      <Modal opened={opened} onClose={close} title="Delete this response?" centered radius="md">
        <Stack gap="lg">
          <Text size="sm">
            The response, its answers and its sentiment analysis will be permanently removed. This cannot be undone.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={close} disabled={loading}>
              Cancel
            </Button>
            <Button color="red" leftSection={<IconTrash size={16} />} onClick={onConfirm} loading={loading}>
              Delete response
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}

export default DeleteResponseButton;
