import type { ReactNode } from 'react';
import { Alert, Button, Group, Text } from '@mantine/core';
import { IconAlertTriangle, IconRefresh } from '@tabler/icons-react';

export interface ErrorStateProps {
  title?: ReactNode;
  message?: ReactNode;
  /** When provided, shows a "Try again" button. */
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorState({
  title = 'Something went wrong',
  message = 'We could not load this content. Please try again.',
  onRetry,
  retryLabel = 'Try again',
}: ErrorStateProps) {
  return (
    <Alert
      variant="light"
      color="red"
      radius="md"
      title={title}
      icon={<IconAlertTriangle size={20} />}
      role="alert"
    >
      <Text size="sm">{message}</Text>
      {onRetry ? (
        <Group mt="sm">
          <Button
            size="xs"
            variant="white"
            color="red"
            leftSection={<IconRefresh size={14} />}
            onClick={onRetry}
          >
            {retryLabel}
          </Button>
        </Group>
      ) : null}
    </Alert>
  );
}

export default ErrorState;
