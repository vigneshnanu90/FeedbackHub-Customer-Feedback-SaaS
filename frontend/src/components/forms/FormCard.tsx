import type { ReactNode } from 'react';
import { ActionIcon, Anchor, Card, Divider, Group, Menu, Stack, Text, Tooltip } from '@mantine/core';
import {
  IconCopy,
  IconDotsVertical,
  IconExternalLink,
  IconEye,
  IconLock,
  IconLockOpen,
  IconMessageDots,
  IconPencil,
  IconTrash,
} from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router-dom';
import { formatDateTime, formatNumber, formatRelative } from '../../lib/format';
import type { FormSummary } from '../../types';
import { FormStatusBadge } from './FormStatusBadge';
import { SentimentScore } from './SentimentScore';
import classes from './FormCard.module.css';

export interface FormCardProps {
  form: FormSummary;
  onDuplicate: (form: FormSummary) => void;
  onToggleStatus: (form: FormSummary) => void;
  onDelete: (form: FormSummary) => void;
  /** Disables the menu while a mutation on this form is running. */
  busy?: boolean;
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <Stack gap={2}>
      <Text size="xs" c="dimmed" tt="uppercase" fw={600}>
        {label}
      </Text>
      {typeof value === 'string' || typeof value === 'number' ? (
        <Text size="sm" fw={600}>
          {value}
        </Text>
      ) : (
        value
      )}
    </Stack>
  );
}

export function FormCard({ form, onDuplicate, onToggleStatus, onDelete, busy = false }: FormCardProps) {
  const navigate = useNavigate();
  return (
    <Card className={classes.card} padding="lg">
      <Card.Section className={form.is_active ? classes.accent : classes.accentClosed} />
      <Group justify="space-between" align="flex-start" wrap="nowrap" mt="sm" gap="xs">
        <Stack gap={4} miw={0} flex={1}>
          <FormStatusBadge isActive={form.is_active} />
          <Anchor component={Link} to={`/forms/${form.id}`} c="inherit" fw={700} size="lg" lineClamp={1}>
            {form.title}
          </Anchor>
        </Stack>
        <Menu position="bottom-end" shadow="md" width={200} withinPortal>
          <Menu.Target>
            <ActionIcon variant="subtle" color="gray" aria-label={`Actions for ${form.title}`} disabled={busy}>
              <IconDotsVertical size={18} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item leftSection={<IconEye size={16} />} onClick={() => navigate(`/forms/${form.id}`)}>
              Open
            </Menu.Item>
            <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => navigate(`/forms/${form.id}/edit`)}>
              Edit
            </Menu.Item>
            <Menu.Item
              leftSection={<IconMessageDots size={16} />}
              onClick={() => navigate(`/forms/${form.id}/responses`)}
            >
              View responses
            </Menu.Item>
            <Menu.Item
              leftSection={<IconExternalLink size={16} />}
              component="a"
              href={form.public_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open public form
            </Menu.Item>
            <Menu.Divider />
            <Menu.Item leftSection={<IconCopy size={16} />} onClick={() => onDuplicate(form)}>
              Duplicate
            </Menu.Item>
            <Menu.Item
              leftSection={form.is_active ? <IconLock size={16} /> : <IconLockOpen size={16} />}
              onClick={() => onToggleStatus(form)}
            >
              {form.is_active ? 'Close form' : 'Reopen form'}
            </Menu.Item>
            <Menu.Divider />
            <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={() => onDelete(form)}>
              Delete
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </Group>

      <Text size="sm" c="dimmed" lineClamp={2} mt="xs" mih={40}>
        {form.description || 'No description'}
      </Text>

      <Divider my="md" />

      <Group justify="space-between" wrap="nowrap" gap="sm" mt="auto">
        <Stat label="Questions" value={formatNumber(form.question_count)} />
        <Stat label="Responses" value={formatNumber(form.response_count)} />
        <Stat label="Sentiment" value={<SentimentScore score={form.avg_sentiment_score} />} />
      </Group>

      <Tooltip label={`Last updated ${formatDateTime(form.updated_at)}`} withArrow>
        <Text size="xs" c="dimmed" mt="md" w="fit-content">
          Updated {formatRelative(form.updated_at)}
        </Text>
      </Tooltip>
    </Card>
  );
}

export default FormCard;
