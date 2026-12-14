import { ActionIcon, Badge, Card, Collapse, Group, Text, ThemeIcon, Tooltip, UnstyledButton } from '@mantine/core';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { IconChevronDown, IconChevronUp, IconCopy, IconGripVertical, IconTrash } from '@tabler/icons-react';
import { QUESTION_TYPE_META } from '../../../lib/constants';
import { questionHasErrors, type DraftErrors, type DraftQuestion } from './draft';
import { QuestionEditor } from './QuestionEditor';
import classes from './FormBuilder.module.css';

export interface SortableQuestionCardProps {
  question: DraftQuestion;
  index: number;
  errors: DraftErrors;
  expanded: boolean;
  canDelete: boolean;
  canDuplicate: boolean;
  onToggle: () => void;
  onChange: (question: DraftQuestion) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function SortableQuestionCard({
  question,
  index,
  errors,
  expanded,
  canDelete,
  canDuplicate,
  onToggle,
  onChange,
  onDuplicate,
  onDelete,
}: SortableQuestionCardProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: question.key,
  });
  const meta = QUESTION_TYPE_META[question.type];
  const TypeIcon = meta.icon;
  const hasErrors = questionHasErrors(errors, question.key);
  const bodyId = `question-body-${question.key}`;

  const className = [classes.sortableItem, isDragging ? classes.dragging : '', hasErrors ? classes.cardError : '']
    .filter(Boolean)
    .join(' ');

  return (
    <Card
      ref={setNodeRef}
      className={className}
      padding="sm"
      // dnd-kit computes the drag transform at runtime; it can only be applied as an inline style.
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <Group gap="xs" wrap="nowrap">
        <ActionIcon
          ref={setActivatorNodeRef}
          variant="subtle"
          color="gray"
          className={classes.handle}
          aria-label={`Drag to reorder question ${index + 1}`}
          {...attributes}
          {...listeners}
        >
          <IconGripVertical size={18} />
        </ActionIcon>
        <UnstyledButton
          className={classes.headerButton}
          onClick={onToggle}
          aria-expanded={expanded}
          aria-controls={bodyId}
        >
          <Group gap="sm" wrap="nowrap">
            <ThemeIcon variant="light" color={meta.color} radius="md" size="md">
              <TypeIcon size={16} />
            </ThemeIcon>
            <div className={classes.headerButton}>
              <Text size="sm" fw={600} truncate="end">
                {index + 1}. {question.label.trim() || 'Untitled question'}
              </Text>
              <Group gap={6}>
                <Text size="xs" c="dimmed">
                  {meta.label}
                </Text>
                {question.is_required ? (
                  <Badge size="xs" variant="light" color="indigo">
                    Required
                  </Badge>
                ) : null}
                {hasErrors ? (
                  <Badge size="xs" variant="light" color="red">
                    Needs attention
                  </Badge>
                ) : null}
              </Group>
            </div>
          </Group>
        </UnstyledButton>
        <Tooltip label="Duplicate" withArrow>
          <ActionIcon
            variant="subtle"
            color="gray"
            aria-label={`Duplicate question ${index + 1}`}
            onClick={onDuplicate}
            disabled={!canDuplicate}
          >
            <IconCopy size={16} />
          </ActionIcon>
        </Tooltip>
        <Tooltip label={canDelete ? 'Delete' : 'A form needs at least one question'} withArrow>
          <ActionIcon
            variant="subtle"
            color="red"
            aria-label={`Delete question ${index + 1}`}
            onClick={onDelete}
            disabled={!canDelete}
          >
            <IconTrash size={16} />
          </ActionIcon>
        </Tooltip>
        <ActionIcon
          variant="subtle"
          color="gray"
          aria-label={expanded ? 'Collapse question' : 'Expand question'}
          onClick={onToggle}
        >
          {expanded ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
        </ActionIcon>
      </Group>
      <Collapse expanded={expanded} id={bodyId}>
        <Card.Section withBorder inheritPadding py="md" mt="sm">
          <QuestionEditor question={question} errors={errors} onChange={onChange} />
        </Card.Section>
      </Collapse>
    </Card>
  );
}

export default SortableQuestionCard;
