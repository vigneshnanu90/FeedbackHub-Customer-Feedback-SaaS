import { Center, Loader, Stack, Text } from '@mantine/core';

export interface LoadingStateProps {
  /** Optional caption under the spinner. */
  message?: string;
  /** Fill the whole viewport (used for route-level suspense / auth bootstrap). */
  fullScreen?: boolean;
}

export function LoadingState({ message, fullScreen = false }: LoadingStateProps) {
  return (
    <Center mih={fullScreen ? '100vh' : 240} w="100%" role="status" aria-live="polite">
      <Stack align="center" gap="sm">
        <Loader type="dots" size="lg" />
        <Text c="dimmed" size="sm">
          {message ?? 'Loading…'}
        </Text>
      </Stack>
    </Center>
  );
}

export default LoadingState;
