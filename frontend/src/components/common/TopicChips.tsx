import { Badge, Group, Text, type MantineSize } from '@mantine/core';

export interface TopicChipsProps {
  topics: string[] | null | undefined;
  /** Show at most this many chips, then "+N". */
  max?: number;
  size?: MantineSize;
  color?: string;
  /** Text shown when there are no topics; pass null to render nothing. */
  emptyText?: string | null;
  /** Makes chips clickable (e.g. to filter by topic). */
  onTopicClick?: (topic: string) => void;
}

export function TopicChips({
  topics,
  max,
  size = 'sm',
  color = 'indigo',
  emptyText = null,
  onTopicClick,
}: TopicChipsProps) {
  const list = topics ?? [];
  if (list.length === 0) {
    return emptyText ? (
      <Text size="xs" c="dimmed">
        {emptyText}
      </Text>
    ) : null;
  }
  const visible = max !== undefined ? list.slice(0, max) : list;
  const hidden = list.length - visible.length;

  return (
    <Group gap={6} wrap="wrap">
      {visible.map((topic) => (
        <Badge
          key={topic}
          size={size}
          variant="outline"
          color={color}
          tt="none"
          component={onTopicClick ? 'button' : 'span'}
          onClick={onTopicClick ? () => onTopicClick(topic) : undefined}
        >
          #{topic}
        </Badge>
      ))}
      {hidden > 0 ? (
        <Badge size={size} variant="transparent" color="gray" tt="none">
          +{hidden}
        </Badge>
      ) : null}
    </Group>
  );
}

export default TopicChips;
