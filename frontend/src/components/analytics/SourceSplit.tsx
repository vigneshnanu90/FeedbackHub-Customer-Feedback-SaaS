import { Group, RingProgress, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconLink, IconQrcode } from '@tabler/icons-react';
import { formatNumber } from '../../lib/format';
import type { SourceCounts } from '../../types';
import { ChartCard } from './ChartCard';
import { ChartEmpty } from './ChartEmpty';

export interface SourceSplitProps {
  sources: SourceCounts | undefined;
  loading?: boolean;
}

/** QR vs link share of responses. */
export function SourceSplit({ sources, loading = false }: SourceSplitProps) {
  const link = sources?.link ?? 0;
  const qr = sources?.qr ?? 0;
  const total = link + qr;
  const qrPct = total > 0 ? (qr / total) * 100 : 0;
  const linkPct = total > 0 ? 100 - qrPct : 0;

  const rows = [
    { key: 'qr', label: 'QR code', value: qr, pct: qrPct, color: 'violet', icon: IconQrcode },
    { key: 'link', label: 'Link', value: link, pct: linkPct, color: 'blue', icon: IconLink },
  ];

  return (
    <ChartCard title="Sources" description="How respondents reached your forms" loading={loading && !sources} height={180}>
      {total > 0 ? (
        <Group justify="center" gap="xl" wrap="wrap">
          <RingProgress
            size={150}
            thickness={16}
            roundCaps
            sections={[
              { value: qrPct, color: 'violet.6', tooltip: `QR code: ${formatNumber(qr)}` },
              { value: linkPct, color: 'blue.5', tooltip: `Link: ${formatNumber(link)}` },
            ]}
            label={
              <Stack gap={0} align="center">
                <Text fw={800} size="lg">
                  {Math.round(qrPct)}%
                </Text>
                <Text size="xs" c="dimmed">
                  via QR
                </Text>
              </Stack>
            }
            aria-label={`QR ${Math.round(qrPct)} percent, link ${Math.round(linkPct)} percent`}
          />
          <Stack gap="sm">
            {rows.map((row) => {
              const RowIcon = row.icon;
              return (
                <Group key={row.key} gap="sm" wrap="nowrap">
                  <ThemeIcon variant="light" color={row.color} radius="md">
                    <RowIcon size={16} />
                  </ThemeIcon>
                  <Stack gap={0}>
                    <Text size="sm" fw={600}>
                      {row.label}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {formatNumber(row.value)} · {Math.round(row.pct)}%
                    </Text>
                  </Stack>
                </Group>
              );
            })}
          </Stack>
        </Group>
      ) : (
        <ChartEmpty height={180} message="No responses in this period yet" />
      )}
    </ChartCard>
  );
}

export default SourceSplit;
