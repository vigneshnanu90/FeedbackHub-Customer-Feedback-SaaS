import { Button, Center, Image, Paper, Skeleton, Stack, Text } from '@mantine/core';
import { IconQrcodeOff, IconRefresh } from '@tabler/icons-react';
import { useQrImage } from '../../hooks/useSharing';

export interface QrPreviewProps {
  /** API-relative QR path (ShareInfo.qr_png_path). */
  path: string | null | undefined;
  /** Pixel size requested from the API. */
  size?: number;
  /** Rendered width/height in px. */
  displaySize?: number;
  alt: string;
}

/** Auth-protected QR image loaded as a blob; object URL is revoked on unmount. */
export function QrPreview({ path, size = 512, displaySize = 200, alt }: QrPreviewProps) {
  const { url, isLoading, error, reload } = useQrImage(path, size);

  return (
    <Paper withBorder radius="md" p="sm" bg="white" w={displaySize + 26} mx="auto">
      {url ? (
        <Image src={url} alt={alt} w={displaySize} h={displaySize} fit="contain" />
      ) : error ? (
        <Center w={displaySize} h={displaySize}>
          <Stack align="center" gap="xs">
            <IconQrcodeOff size={32} color="var(--mantine-color-gray-5)" aria-hidden />
            <Text size="xs" c="dimmed" ta="center">
              {error}
            </Text>
            <Button size="compact-xs" variant="light" leftSection={<IconRefresh size={12} />} onClick={reload}>
              Retry
            </Button>
          </Stack>
        </Center>
      ) : (
        <Skeleton w={displaySize} h={displaySize} visible={isLoading || !path} aria-label="Loading QR code" />
      )}
    </Paper>
  );
}

export default QrPreview;
