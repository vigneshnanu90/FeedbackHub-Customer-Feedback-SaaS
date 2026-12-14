import { AppShell, Avatar, Burger, Group, Menu, NavLink, Text, ThemeIcon, UnstyledButton } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import {
  IconChevronDown,
  IconForms,
  IconLayoutDashboard,
  IconLogout,
  IconMessageCircle2,
  IconSettings,
  IconUser,
  type Icon,
} from '@tabler/icons-react';
import { Suspense } from 'react';
import { NavLink as RouterNavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { LoadingState } from '../common/LoadingState';

interface NavItem {
  label: string;
  to: string;
  icon: Icon;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', to: '/dashboard', icon: IconLayoutDashboard },
  { label: 'Forms', to: '/forms', icon: IconForms },
  { label: 'Settings', to: '/settings', icon: IconSettings },
];

function getInitials(name: string | null | undefined, email: string | undefined): string {
  const source = name?.trim() || email || '?';
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const initials = parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
  return initials || '?';
}

export function Logo() {
  return (
    <Group gap="xs" wrap="nowrap">
      <ThemeIcon size="lg" radius="md" variant="gradient" gradient={{ from: 'indigo', to: 'violet', deg: 135 }}>
        <IconMessageCircle2 size={20} />
      </ThemeIcon>
      <Text fw={800} size="lg" variant="gradient" gradient={{ from: 'indigo', to: 'violet', deg: 135 }}>
        FeedbackHub
      </Text>
    </Group>
  );
}

export function AppLayout() {
  const [opened, { toggle, close }] = useDisclosure(false);
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <AppShell
      header={{ height: 60 }}
      navbar={{ width: 240, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="md"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Toggle navigation" />
            <UnstyledButton component={RouterNavLink} to="/dashboard" aria-label="FeedbackHub home">
              <Logo />
            </UnstyledButton>
          </Group>

          <Menu position="bottom-end" width={220} shadow="md" withinPortal>
            <Menu.Target>
              <UnstyledButton aria-label="User menu">
                <Group gap="xs" wrap="nowrap">
                  <Avatar color="indigo" radius="xl" size="sm">
                    {getInitials(user?.full_name, user?.email)}
                  </Avatar>
                  <Text size="sm" fw={500} visibleFrom="xs" maw={180} truncate="end">
                    {user?.full_name || user?.email}
                  </Text>
                  <IconChevronDown size={14} />
                </Group>
              </UnstyledButton>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>
                <Text size="xs" truncate="end">
                  {user?.email}
                </Text>
              </Menu.Label>
              <Menu.Item leftSection={<IconUser size={16} />} onClick={() => navigate('/profile')}>
                Profile
              </Menu.Item>
              <Menu.Item leftSection={<IconSettings size={16} />} onClick={() => navigate('/settings')}>
                Settings
              </Menu.Item>
              <Menu.Divider />
              <Menu.Item color="red" leftSection={<IconLogout size={16} />} onClick={() => void handleLogout()}>
                Logout
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="sm">
        <AppShell.Section grow>
          {NAV_ITEMS.map((item) => {
            const ItemIcon = item.icon;
            const active = location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
            return (
              <NavLink
                key={item.to}
                component={RouterNavLink}
                to={item.to}
                label={item.label}
                leftSection={<ItemIcon size={18} stroke={1.6} />}
                active={active}
                variant="light"
                onClick={close}
                mb={4}
              />
            );
          })}
        </AppShell.Section>
        <AppShell.Section>
          <Text size="xs" c="dimmed" px="sm" py="xs">
            Collect feedback. Understand customers.
          </Text>
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main bg="var(--mantine-color-gray-0)">
        <Suspense fallback={<LoadingState />}>
          <Outlet />
        </Suspense>
      </AppShell.Main>
    </AppShell>
  );
}

export default AppLayout;
