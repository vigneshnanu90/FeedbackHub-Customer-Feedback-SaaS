import { Badge, type MantineSize } from '@mantine/core';

export interface FormStatusBadgeProps {
  isActive: boolean;
  size?: MantineSize;
}

export function FormStatusBadge({ isActive, size = 'sm' }: FormStatusBadgeProps) {
  return (
    <Badge color={isActive ? 'teal' : 'gray'} variant={isActive ? 'light' : 'outline'} size={size}>
      {isActive ? 'Active' : 'Closed'}
    </Badge>
  );
}

export default FormStatusBadge;
