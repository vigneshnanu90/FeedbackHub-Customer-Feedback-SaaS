import { Badge, type MantineSize } from '@mantine/core';
import { IconLink, IconQrcode } from '@tabler/icons-react';
import type { ResponseSource } from '../../types';

export interface SourceBadgeProps {
  source: ResponseSource;
  size?: MantineSize;
}

/** "QR" / "Link" badge showing how a response was collected. */
export function SourceBadge({ source, size = 'sm' }: SourceBadgeProps) {
  return source === 'qr' ? (
    <Badge size={size} variant="light" color="violet" leftSection={<IconQrcode size={12} />}>
      QR
    </Badge>
  ) : (
    <Badge size={size} variant="light" color="blue" leftSection={<IconLink size={12} />}>
      Link
    </Badge>
  );
}

export default SourceBadge;
