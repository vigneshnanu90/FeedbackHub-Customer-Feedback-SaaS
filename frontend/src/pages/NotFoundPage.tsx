import { Button, Center, Container, Group, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { IconArrowLeft, IconHome, IconMapOff } from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router-dom';

export default function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <Center mih="100vh" bg="var(--mantine-color-gray-0)">
      <Container size="sm" py="xl">
        <Stack align="center" gap="md" ta="center">
          <ThemeIcon size={80} radius="xl" variant="light" color="indigo">
            <IconMapOff size={40} stroke={1.5} />
          </ThemeIcon>
          <Text
            fw={900}
            fz={72}
            lh={1}
            variant="gradient"
            gradient={{ from: 'indigo', to: 'violet', deg: 135 }}
            aria-hidden="true"
          >
            404
          </Text>
          <Title order={2}>Page not found</Title>
          <Text c="dimmed" maw={420}>
            The page you are looking for does not exist or may have been moved. Check the address, or head back to
            your dashboard.
          </Text>
          <Group mt="sm">
            <Button variant="default" leftSection={<IconArrowLeft size={16} />} onClick={() => navigate(-1)}>
              Go back
            </Button>
            <Button component={Link} to="/dashboard" variant="gradient" leftSection={<IconHome size={16} />}>
              Go to dashboard
            </Button>
          </Group>
        </Stack>
      </Container>
    </Center>
  );
}
