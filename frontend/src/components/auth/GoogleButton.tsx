import { Button } from '@mantine/core';
import { IconBrandGoogleFilled } from '@tabler/icons-react';
import { GOOGLE_AUTH_URL } from '../../services/authService';

export interface GoogleButtonProps {
  label?: string;
}

/** Full-page navigation to the backend Google OAuth entrypoint. */
export function GoogleButton({ label = 'Continue with Google' }: GoogleButtonProps) {
  return (
    <Button
      component="a"
      href={GOOGLE_AUTH_URL}
      variant="default"
      size="md"
      fullWidth
      leftSection={<IconBrandGoogleFilled size={18} />}
    >
      {label}
    </Button>
  );
}

export default GoogleButton;
