import {
  CHOICE_QUESTION_TYPES,
  DEFAULT_RATING_SCALE,
  DEFAULT_THANK_YOU_MESSAGE,
  MAX_CHOICES,
  MAX_QUESTIONS,
  MAX_RATING_SCALE,
  MIN_CHOICES,
  MIN_RATING_SCALE,
} from '../../../lib/constants';
import type { FormCreate, FormOut, QuestionIn, QuestionType } from '../../../types';

/** Client-side editable question. `key` is a stable local id used for React keys and dnd-kit. */
export interface DraftQuestion {
  key: string;
  /** Present for questions that already exist on the server (kept/updated on PUT). */
  id?: number;
  type: QuestionType;
  label: string;
  help_text: string;
  is_required: boolean;
  choices: string[];
  scale_max: number;
}

export interface DraftForm {
  title: string;
  description: string;
  thank_you_message: string;
  questions: DraftQuestion[];
}

/** Validation errors keyed by `title`, `description`, `thank_you_message`, `questions`, or `<questionKey>.<field>`. */
export type DraftErrors = Record<string, string>;

export const LIMITS = {
  title: 200,
  label: 300,
  helpText: 500,
  thankYou: 500,
  choice: 100,
} as const;

let keyCounter = 0;
export function newKey(): string {
  keyCounter += 1;
  return `q-${Date.now().toString(36)}-${keyCounter}`;
}

export function isChoiceType(type: QuestionType): boolean {
  return CHOICE_QUESTION_TYPES.includes(type);
}

const DEFAULT_LABELS: Record<QuestionType, string> = {
  rating: 'How would you rate your experience?',
  nps: 'How likely are you to recommend us to a friend or colleague?',
  short_text: '',
  long_text: 'What could we do better?',
  single_choice: '',
  multiple_choice: '',
};

export function createQuestion(type: QuestionType): DraftQuestion {
  return {
    key: newKey(),
    type,
    label: DEFAULT_LABELS[type],
    help_text: '',
    is_required: false,
    choices: isChoiceType(type) ? ['Option 1', 'Option 2'] : [],
    scale_max: DEFAULT_RATING_SCALE,
  };
}

/** Change a question's type, keeping compatible settings. */
export function changeQuestionType(question: DraftQuestion, type: QuestionType): DraftQuestion {
  const choices =
    isChoiceType(type) && question.choices.length < MIN_CHOICES
      ? [...question.choices, ...['Option 1', 'Option 2'].slice(question.choices.length)]
      : question.choices;
  return { ...question, type, choices };
}

export function duplicateQuestion(question: DraftQuestion): DraftQuestion {
  return { ...question, id: undefined, key: newKey(), choices: [...question.choices] };
}

export function emptyDraft(): DraftForm {
  return {
    title: '',
    description: '',
    thank_you_message: DEFAULT_THANK_YOU_MESSAGE,
    questions: [{ ...createQuestion('rating'), is_required: true }, createQuestion('long_text')],
  };
}

export function draftFromForm(form: FormOut): DraftForm {
  return {
    title: form.title,
    description: form.description ?? '',
    thank_you_message: form.thank_you_message,
    questions: [...form.questions]
      .sort((a, b) => a.position - b.position)
      .map((q) => ({
        key: newKey(),
        id: q.id,
        type: q.type,
        label: q.label,
        help_text: q.help_text ?? '',
        is_required: q.is_required,
        choices: q.choices ?? [],
        scale_max: q.scale_max ?? DEFAULT_RATING_SCALE,
      })),
  };
}

function questionToPayload(q: DraftQuestion): QuestionIn {
  const payload: QuestionIn = {
    type: q.type,
    label: q.label.trim(),
    help_text: q.help_text.trim() || null,
    is_required: q.is_required,
    choices: isChoiceType(q.type) ? q.choices.map((c) => c.trim()) : null,
    scale_max: q.type === 'rating' ? q.scale_max : null,
  };
  if (q.id !== undefined) payload.id = q.id;
  return payload;
}

export function draftToPayload(draft: DraftForm): FormCreate {
  return {
    title: draft.title.trim(),
    description: draft.description.trim() || null,
    thank_you_message: draft.thank_you_message.trim() || DEFAULT_THANK_YOU_MESSAGE,
    questions: draft.questions.map(questionToPayload),
  };
}

/** Mirror of the backend rules in the contract (§4 Question/answer rules). */
export function validateDraft(draft: DraftForm): DraftErrors {
  const errors: DraftErrors = {};
  const title = draft.title.trim();
  if (!title) errors.title = 'Give your form a title';
  else if (title.length > LIMITS.title) errors.title = `Title must be at most ${LIMITS.title} characters`;
  if (draft.thank_you_message.trim().length > LIMITS.thankYou) {
    errors.thank_you_message = `Thank-you message must be at most ${LIMITS.thankYou} characters`;
  }

  if (draft.questions.length === 0) errors.questions = 'Add at least one question';
  else if (draft.questions.length > MAX_QUESTIONS) errors.questions = `A form can have at most ${MAX_QUESTIONS} questions`;

  draft.questions.forEach((q) => {
    const label = q.label.trim();
    if (!label) errors[`${q.key}.label`] = 'Question text is required';
    else if (label.length > LIMITS.label) errors[`${q.key}.label`] = `At most ${LIMITS.label} characters`;
    if (q.help_text.trim().length > LIMITS.helpText) {
      errors[`${q.key}.help_text`] = `At most ${LIMITS.helpText} characters`;
    }
    if (q.type === 'rating' && (q.scale_max < MIN_RATING_SCALE || q.scale_max > MAX_RATING_SCALE)) {
      errors[`${q.key}.scale_max`] = `Scale must be between ${MIN_RATING_SCALE} and ${MAX_RATING_SCALE}`;
    }
    if (isChoiceType(q.type)) {
      const trimmed = q.choices.map((c) => c.trim());
      if (trimmed.length < MIN_CHOICES) errors[`${q.key}.choices`] = `Add at least ${MIN_CHOICES} options`;
      else if (trimmed.length > MAX_CHOICES) errors[`${q.key}.choices`] = `At most ${MAX_CHOICES} options`;
      else if (trimmed.some((c) => !c)) errors[`${q.key}.choices`] = 'Options cannot be empty';
      else if (trimmed.some((c) => c.length > LIMITS.choice)) {
        errors[`${q.key}.choices`] = `Options must be at most ${LIMITS.choice} characters`;
      } else if (new Set(trimmed.map((c) => c.toLowerCase())).size !== trimmed.length) {
        errors[`${q.key}.choices`] = 'Options must be unique';
      }
    }
  });
  return errors;
}

export function questionHasErrors(errors: DraftErrors, key: string): boolean {
  const prefix = `${key}.`;
  return Object.keys(errors).some((k) => k.startsWith(prefix));
}

/** Ids of server-side questions present in `original` but no longer in `current` (their answers get deleted). */
export function removedQuestionIds(original: DraftForm, current: DraftForm): number[] {
  const kept = new Set(current.questions.map((q) => q.id).filter((id): id is number => id !== undefined));
  return original.questions
    .map((q) => q.id)
    .filter((id): id is number => id !== undefined && !kept.has(id));
}
