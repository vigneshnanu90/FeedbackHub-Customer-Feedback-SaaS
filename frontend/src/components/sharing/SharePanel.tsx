import { Alert, Button, Card, Group, SimpleGrid, Skeleton, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { IconAlertTriangle, IconDownload, IconPrinter, IconQrcode } from '@tabler/icons-react';
import { Link } from 'react-router-dom';
import { useQrDownload, useShareInfo } from '../../hooks/useSharing';
import { getErrorMessage } from '../../services/api';
import { ErrorState } from '../common/ErrorState';
import { CopyLinkField } from './CopyLinkField';
import { QrPreview } from './QrPreview';

export interface SharePanelProps {
  formId: number;
  formTitle: string;
  isActive: boolean;
}

/** Public link + QR code preview/download + printable poster link. */
export function SharePanel({ formId, formTitle, isActive }: SharePanelProps) {
  const { data: share, isLoading, isError, error, refetch } = useShareInfo(formId);
  const { download, downloading } = useQrDownload(share);

  return (
    <Card>
      <Group gap="sm" mb="md" wrap="nowrap">
        <ThemeIcon variant="gradient" size="lg" radius="md">
          <IconQrcode size={20} />
        </ThemeIcon>
        <div>
          <Title order={4}>Share</Title>
          <Text size="sm" c="dimmed">
            Send the link or print the QR code.
          </Text>
        </div>
      </Group>

      {!isActive ? (
        <Alert color="orange" variant="light" icon={<IconAlertTriangle size={16} />} mb="md" p="xs">
          This form is closed. Visitors will see a “no longer accepting responses” message.
        </Alert>
      ) : null}

      {isLoading ? (
        <Stack gap="md">
          <Skeleton h={58} />
          <Skeleton h={226} w={226} mx="auto" />
          <Skeleton h={36} />
        </Stack>
      ) : isError || !share ? (
        <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
      ) : (
        <Stack gap="md">
          <CopyLinkField url={share.public_url} />
          <QrPreview path={share.qr_png_path} alt={`QR code for ${formTitle}`} />
          <Text size="xs" c="dimmed" ta="center">
            Scans are tagged as “QR code” so you can compare channels.
          </Text>
          <SimpleGrid cols={2} spacing="xs">
            <Button
              variant="light"
              leftSection={<IconDownload size={16} />}
              loading={downloading === 'png'}
              disabled={downloading !== null}
              onClick={() => void download('png')}
            >
              PNG
            </Button>
            <Button
              variant="light"
              leftSection={<IconDownload size={16} />}
              loading={downloading === 'svg'}
              disabled={downloading !== null}
              onClick={() => void download('svg')}
            >
              SVG
            </Button>
          </SimpleGrid>
          <Button
            component={Link}
            to={`/forms/${formId}/poster`}
            variant="default"
            leftSection={<IconPrinter size={16} />}
            fullWidth
          >
            Print poster
          </Button>
        </Stack>
      )}
    </Card>
  );
}

export default SharePanel;
