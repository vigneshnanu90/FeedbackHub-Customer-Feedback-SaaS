import { Badge, Button, Card, Container, Group, SimpleGrid, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { IconBell, IconLogout, IconUserCircle, IconUsersGroup, type Icon } from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router-dom';
import { AccountDetails } from '../components/auth/AccountDetails';
import { LoadingState } from '../components/common/LoadingState';
import { PageHeader } from '../components/common/PageHeader';
import { useAuth } from '../context/AuthContext';

interface ComingSoonItem {
  icon: Icon;
  title: string;
  description: string;
}

const COMING_SOON: ComingSoonItem[] = [
  {
    icon: IconBell,
    title: 'Email notifications',
    description: 'Get alerted when a customer leaves negative feedback, plus weekly digests.',
  },
  {
    icon: IconUsersGroup,
    title: 'Team workspaces',
    description: 'Invite teammates, share forms and triage responses together.',
  },
];

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  if (!user) return <LoadingState />;

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <Container size="lg" py="md">
      <PageHeader title="Settings" description="Account information and workspace preferences." />
      <Stack gap="lg">
        <Card>
          <Group justify="space-between" mb="md" wrap="wrap">
            <div>
              <Title order={4}>Account</Title>
              <Text size="sm" c="dimmed">
                Signed in as {user.full_name || user.email}
              </Text>
            </div>
            <Button
              component={Link}
              to="/profile"
              variant="light"
              leftSection={<IconUserCircle size={16} />}
            >
              Edit profile
            </Button>
          </Group>
          <AccountDetails user={user} />
        </Card>

        <div>
          <Title order={4} mb="sm">
            Coming soon
          </Title>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
            {COMING_SOON.map((item) => {
              const ItemIcon = item.icon;
              return (
                <Card key={item.title}>
                  <Group justify="space-between" align="flex-start" mb="xs">
                    <ThemeIcon variant="light" size="lg" radius="md">
                      <ItemIcon size={20} />
                    </ThemeIcon>
                    <Badge variant="light" color="violet">
                      Post-MVP
                    </Badge>
                  </Group>
                  <Text fw={600}>{item.title}</Text>
                  <Text size="sm" c="dimmed">
                    {item.description}
                  </Text>
                </Card>
              );
            })}
          </SimpleGrid>
        </div>

        <Card>
          <Group justify="space-between" wrap="wrap">
            <div>
              <Title order={4}>Sign out</Title>
              <Text size="sm" c="dimmed">
                End your session on this device.
              </Text>
            </div>
            <Button color="red" variant="light" leftSection={<IconLogout size={16} />} onClick={() => void handleSignOut()}>
              Sign out
            </Button>
          </Group>
        </Card>
      </Stack>
    </Container>
  );
}
