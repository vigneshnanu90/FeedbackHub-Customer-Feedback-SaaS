import { Box, Button, Center, Group, Stack, Text, Title } from '@mantine/core';
import { IconArrowLeft, IconPrinter } from '@tabler/icons-react';
import { Link, useParams } from 'react-router-dom';
import { ErrorState } from '../components/common/ErrorState';
import { LoadingState } from '../components/common/LoadingState';
import { Logo } from '../components/layout/AppLayout';
import { QrPreview } from '../components/sharing/QrPreview';
import classes from '../components/sharing/QrPoster.module.css';
import { useFormDetail } from '../hooks/useForms';
import { useShareInfo } from '../hooks/useSharing';
import { getErrorMessage } from '../services/api';

export default function QrPosterPage() {
  const { formId: rawId } = useParams<{ formId: string }>();
  const parsed = Number(rawId);
  const formId = Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  const form = useFormDetail(formId);
  const share = useShareInfo(formId);

  const isLoading = form.isLoading || share.isLoading;
  const error = form.error ?? share.error;

  return (
    <Box className={classes.page} component="main">
      <Group justify="space-between" maw={640} mx="auto" mb="lg" className={classes.noPrint}>
        <Button
          component={Link}
          to={formId ? `/forms/${formId}` : '/forms'}
          variant="subtle"
          color="gray"
          leftSection={<IconArrowLeft size={16} />}
        >
          Back to form
        </Button>
        <Button
          variant="gradient"
          leftSection={<IconPrinter size={16} />}
          onClick={() => window.print()}
          disabled={!form.data || !share.data}
        >
          Print
        </Button>
      </Group>

      {formId === null ? (
        <Center>
          <ErrorState title="Form not found" message="That link doesn't look right." />
        </Center>
      ) : isLoading ? (
        <LoadingState message="Preparing your poster…" />
      ) : error || !form.data || !share.data ? (
        <Box maw={640} mx="auto">
          <ErrorState
            message={getErrorMessage(error)}
            onRetry={() => {
              void form.refetch();
              void share.refetch();
            }}
          />
        </Box>
      ) : (
        <div className={classes.poster}>
          <Stack align="center" gap="lg">
            <Title order={1} fz={{ base: 28, sm: 36 }}>
              {form.data.title}
            </Title>
            {form.data.description ? (
              <Text size="lg" c="dimmed" maw={480}>
                {form.data.description}
              </Text>
            ) : null}
            <QrPreview
              path={share.data.qr_png_path}
              size={1024}
              displaySize={340}
              alt={`QR code linking to ${form.data.title}`}
            />
            <Title order={2} fz={{ base: 22, sm: 28 }} c="indigo.7">
              Scan to share your feedback
            </Title>
            <Text size="sm" c="dimmed">
              Or visit
            </Text>
            <Text fw={600} className={classes.url}>
              {share.data.public_url}
            </Text>
            <Box mt="md" opacity={0.8}>
              <Logo />
            </Box>
          </Stack>
        </div>
      )}
    </Box>
  );
}
