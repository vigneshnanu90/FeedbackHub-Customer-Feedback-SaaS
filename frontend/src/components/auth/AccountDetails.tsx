import type { ReactNode } from 'react';
import { Badge, Group, Stack, Text } from '@mantine/core';
import { IconBrandGoogleFilled, IconMail, IconShieldCheck } from '@tabler/icons-react';
import { formatDate } from '../../lib/format';
import type { UserOut } from '../../types';

export interface AccountDetailsProps {
  user: UserOut;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="md">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Group gap={6} wrap="nowrap" miw={0}>
        {children}
      </Group>
    </Group>
  );
}

/** Read-only account facts: email, sign-in method, verification, member since. */
export function AccountDetails({ user }: AccountDetailsProps) {
  const isGoogle = user.oauth_provider === 'google';
  return (
    <Stack gap="sm">
      <Row label="Email">
        <Text size="sm" fw={500} truncate="end">
          {user.email}
        </Text>
      </Row>
      <Row label="Sign-in method">
        {isGoogle ? (
          <Badge variant="light" color="red" leftSection={<IconBrandGoogleFilled size={12} />}>
            Google
          </Badge>
        ) : (
          <Badge variant="light" color="indigo" leftSection={<IconMail size={12} />}>
            {user.oauth_provider ?? 'Email & password'}
          </Badge>
        )}
      </Row>
      <Row label="Status">
        {user.is_verified ? (
          <Badge variant="light" color="teal" leftSection={<IconShieldCheck size={12} />}>
            Verified
          </Badge>
        ) : (
          <Badge variant="light" color="gray">
            Unverified
          </Badge>
        )}
      </Row>
      <Row label="Member since">
        <Text size="sm" fw={500}>
          {formatDate(user.created_at)}
        </Text>
      </Row>
    </Stack>
  );
}

export default AccountDetails;
