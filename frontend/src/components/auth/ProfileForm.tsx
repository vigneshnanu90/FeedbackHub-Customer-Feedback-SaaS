import { Button, Group, Stack, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useMutation } from '@tanstack/react-query';
import { IconBuilding, IconDeviceFloppy, IconUser } from '@tabler/icons-react';
import { useAuth } from '../../context/AuthContext';
import { getErrorMessage } from '../../services/api';
import { updateProfile } from '../../services/authService';
import type { ProfileUpdate, UserOut } from '../../types';

export interface ProfileFormProps {
  user: UserOut;
}

interface ProfileValues {
  full_name: string;
  company_name: string;
}

export function ProfileForm({ user }: ProfileFormProps) {
  const { setUser } = useAuth();
  const form = useForm<ProfileValues>({
    initialValues: { full_name: user.full_name ?? '', company_name: user.company_name ?? '' },
    validate: {
      full_name: (value) => (value.trim().length > 120 ? 'Name must be at most 120 characters' : null),
      company_name: (value) => (value.trim().length > 120 ? 'Company must be at most 120 characters' : null),
    },
  });

  const mutation = useMutation({
    mutationFn: (payload: ProfileUpdate) => updateProfile(payload),
    onSuccess: (updated: UserOut) => {
      setUser(updated);
      form.setInitialValues({ full_name: updated.full_name ?? '', company_name: updated.company_name ?? '' });
      form.resetDirty({ full_name: updated.full_name ?? '', company_name: updated.company_name ?? '' });
      notifications.show({ color: 'teal', title: 'Profile updated', message: 'Your changes have been saved.' });
    },
    onError: (err: unknown) => {
      notifications.show({ color: 'red', title: 'Could not update profile', message: getErrorMessage(err) });
    },
  });

  return (
    <form
      onSubmit={form.onSubmit((values) =>
        mutation.mutate({
          full_name: values.full_name.trim() || null,
          company_name: values.company_name.trim() || null,
        }),
      )}
      noValidate
    >
      <Stack gap="md">
        <TextInput
          label="Full name"
          placeholder="Jane Doe"
          autoComplete="name"
          leftSection={<IconUser size={16} />}
          {...form.getInputProps('full_name')}
        />
        <TextInput
          label="Company"
          placeholder="Acme Inc."
          autoComplete="organization"
          leftSection={<IconBuilding size={16} />}
          {...form.getInputProps('company_name')}
        />
        <Group justify="flex-end">
          <Button
            variant="subtle"
            color="gray"
            onClick={() => form.reset()}
            disabled={!form.isDirty() || mutation.isPending}
          >
            Reset
          </Button>
          <Button
            type="submit"
            leftSection={<IconDeviceFloppy size={16} />}
            loading={mutation.isPending}
            disabled={!form.isDirty()}
          >
            Save changes
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export default ProfileForm;
