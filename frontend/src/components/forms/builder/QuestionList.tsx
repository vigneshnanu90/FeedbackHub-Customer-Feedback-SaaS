import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Stack } from '@mantine/core';
import { MAX_QUESTIONS } from '../../../lib/constants';
import type { DraftErrors, DraftQuestion } from './draft';
import { SortableQuestionCard } from './SortableQuestionCard';

export interface QuestionListProps {
  questions: DraftQuestion[];
  errors: DraftErrors;
  expandedKey: string | null;
  onExpandedChange: (key: string | null) => void;
  onReorder: (questions: DraftQuestion[]) => void;
  onChange: (question: DraftQuestion) => void;
  onDuplicate: (key: string) => void;
  onDelete: (key: string) => void;
}

/** Drag-and-drop sortable list of question cards (pointer + keyboard). */
export function QuestionList({
  questions,
  errors,
  expandedKey,
  onExpandedChange,
  onReorder,
  onChange,
  onDuplicate,
  onDelete,
}: QuestionListProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = questions.findIndex((q) => q.key === active.id);
    const to = questions.findIndex((q) => q.key === over.id);
    if (from < 0 || to < 0) return;
    onReorder(arrayMove(questions, from, to));
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={questions.map((q) => q.key)} strategy={verticalListSortingStrategy}>
        <Stack gap="sm">
          {questions.map((question, index) => (
            <SortableQuestionCard
              key={question.key}
              question={question}
              index={index}
              errors={errors}
              expanded={expandedKey === question.key}
              canDelete={questions.length > 1}
              canDuplicate={questions.length < MAX_QUESTIONS}
              onToggle={() => onExpandedChange(expandedKey === question.key ? null : question.key)}
              onChange={onChange}
              onDuplicate={() => onDuplicate(question.key)}
              onDelete={() => onDelete(question.key)}
            />
          ))}
        </Stack>
      </SortableContext>
    </DndContext>
  );
}

export default QuestionList;
