import { Center, Stack, Text } from '@mantine/core';
import { IconChartDots } from '@tabler/icons-react';

export interface ChartEmptyProps {
  message?: string;
  height?: number;
}

/** Placeholder shown inside a chart card when there is no data. */
export function ChartEmpty({ message = 'No data for this period yet', height = 220 }: ChartEmptyProps) {
  return (
    <Center h={height}>
      <Stack align="center" gap={6}>
        <IconChartDots size={32} stroke={1.3} color="var(--mantine-color-gray-5)" aria-hidden />
        <Text size="sm" c="dimmed">
          {message}
        </Text>
      </Stack>
    </Center>
  );
}

export default ChartEmpty;
