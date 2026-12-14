import { Avatar, Card, Container, Divider, Grid, Group, Stack, Text, Title } from '@mantine/core';
import { AccountDetails } from '../components/auth/AccountDetails';
import { ProfileForm } from '../components/auth/ProfileForm';
import { LoadingState } from '../components/common/LoadingState';
import { PageHeader } from '../components/common/PageHeader';
import { useAuth } from '../context/AuthContext';

function initialsOf(name: string | null, email: string): string {
  const source = name?.trim() || email;
  return (
    source
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  if (!user) return <LoadingState />;

  return (
    <Container size="lg" py="md">
      <PageHeader title="Profile" description="Manage how you appear across FeedbackHub." />
      <Grid gap="lg">
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Card>
            <Stack align="center" gap="xs" ta="center">
              <Avatar size={84} radius="50%" variant="gradient" gradient={{ from: 'indigo', to: 'violet', deg: 135 }}>
                <Text fz={28} fw={700} c="white">
                  {initialsOf(user.full_name, user.email)}
                </Text>
              </Avatar>
              <Title order={4}>{user.full_name || 'Unnamed user'}</Title>
              <Text size="sm" c="dimmed">
                {user.company_name || 'No company set'}
              </Text>
            </Stack>
            <Divider my="md" />
            <AccountDetails user={user} />
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 7 }}>
          <Card>
            <Group justify="space-between" mb="md">
              <div>
                <Title order={4}>Personal details</Title>
                <Text size="sm" c="dimmed">
                  Your email address is used to sign in and can&apos;t be changed here.
                </Text>
              </div>
            </Group>
            <ProfileForm key={user.id} user={user} />
          </Card>
        </Grid.Col>
      </Grid>
    </Container>
  );
}
