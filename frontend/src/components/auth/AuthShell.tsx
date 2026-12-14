import type { ReactNode } from 'react';
import { Box, Card, Center, Stack, Text, Title } from '@mantine/core';
import { Logo } from '../layout/AppLayout';
import classes from './AuthShell.module.css';

export interface AuthShellProps {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  /** Rendered under the card, e.g. "Don't have an account? Sign up". */
  footer?: ReactNode;
}

/** Centered card on a soft gradient background, used by the login/register/callback pages. */
export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <Box className={classes.root} component="main">
      <Stack gap="lg" w="100%" maw={440} align="stretch">
        <Center>
          <Logo />
        </Center>
        <Card className={classes.card} p={{ base: 'lg', sm: 'xl' }} radius="lg" shadow="md">
          <Stack gap={4} mb="lg" ta="center">
            <Title order={2} fz={{ base: 22, sm: 26 }}>
              {title}
            </Title>
            {subtitle ? (
              <Text c="dimmed" size="sm">
                {subtitle}
              </Text>
            ) : null}
          </Stack>
          {children}
        </Card>
        {footer ? (
          <Text ta="center" size="sm" c="dimmed">
            {footer}
          </Text>
        ) : null}
      </Stack>
    </Box>
  );
}

export default AuthShell;
