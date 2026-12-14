import { ActionIcon, CopyButton, Group, TextInput, Tooltip } from '@mantine/core';
import { IconCheck, IconCopy, IconExternalLink, IconLink } from '@tabler/icons-react';

export interface CopyLinkFieldProps {
  url: string;
  label?: string;
}

/** Read-only URL field with copy + open-in-new-tab buttons. */
export function CopyLinkField({ url, label = 'Public link' }: CopyLinkFieldProps) {
  return (
    <TextInput
      label={label}
      value={url}
      readOnly
      leftSection={<IconLink size={16} />}
      rightSectionWidth={72}
      onFocus={(event) => event.currentTarget.select()}
      rightSection={
        <Group gap={2} wrap="nowrap">
          <CopyButton value={url} timeout={2000}>
            {({ copied, copy }) => (
              <Tooltip label={copied ? 'Copied!' : 'Copy link'} withArrow>
                <ActionIcon
                  variant="subtle"
                  color={copied ? 'teal' : 'gray'}
                  onClick={copy}
                  aria-label={copied ? 'Link copied' : 'Copy link'}
                >
                  {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                </ActionIcon>
              </Tooltip>
            )}
          </CopyButton>
          <Tooltip label="Open in new tab" withArrow>
            <ActionIcon
              variant="subtle"
              color="gray"
              component="a"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open public form in a new tab"
            >
              <IconExternalLink size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
      }
    />
  );
}

export default CopyLinkField;
