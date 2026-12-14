import {
  IconAlignLeft,
  IconCircleCheck,
  IconGauge,
  IconLetterCase,
  IconListCheck,
  IconStar,
  type Icon,
} from '@tabler/icons-react';
import type { AnalysisStatus, QuestionType, ResponseSource, SentimentLabel } from '../types';

export interface QuestionTypeMeta {
  label: string;
  icon: Icon;
  description: string;
  /** Mantine color used for the type's accent. */
  color: string;
}

export const QUESTION_TYPE_META: Record<QuestionType, QuestionTypeMeta> = {
  rating: {
    label: 'Star rating',
    icon: IconStar,
    description: 'Respondents pick 1 to N stars (3–10, default 5).',
    color: 'yellow',
  },
  nps: {
    label: 'Net Promoter Score',
    icon: IconGauge,
    description: 'How likely to recommend, on a 0–10 scale.',
    color: 'grape',
  },
  short_text: {
    label: 'Short text',
    icon: IconLetterCase,
    description: 'A single-line answer (up to 500 characters).',
    color: 'blue',
  },
  long_text: {
    label: 'Long text',
    icon: IconAlignLeft,
    description: 'A paragraph answer (up to 5000 characters).',
    color: 'cyan',
  },
  single_choice: {
    label: 'Single choice',
    icon: IconCircleCheck,
    description: 'Pick exactly one option from a list.',
    color: 'teal',
  },
  multiple_choice: {
    label: 'Multiple choice',
    icon: IconListCheck,
    description: 'Pick one or more options from a list.',
    color: 'orange',
  },
};

/** Ordered list for pickers. */
export const QUESTION_TYPE_OPTIONS: { value: QuestionType; label: string }[] = (
  Object.keys(QUESTION_TYPE_META) as QuestionType[]
).map((value) => ({ value, label: QUESTION_TYPE_META[value].label }));

export const CHOICE_QUESTION_TYPES: readonly QuestionType[] = ['single_choice', 'multiple_choice'];
export const TEXT_QUESTION_TYPES: readonly QuestionType[] = ['short_text', 'long_text'];

export const DEFAULT_RATING_SCALE = 5;
export const MIN_RATING_SCALE = 3;
export const MAX_RATING_SCALE = 10;
export const MIN_CHOICES = 2;
export const MAX_CHOICES = 20;
export const MAX_QUESTIONS = 50;
export const DEFAULT_THANK_YOU_MESSAGE = 'Thanks for your feedback!';

/** Mantine colors per sentiment label. */
export const SENTIMENT_COLORS: Record<SentimentLabel, string> = {
  positive: 'teal',
  neutral: 'gray',
  negative: 'red',
};

export const SENTIMENT_LABELS: Record<SentimentLabel, string> = {
  positive: 'Positive',
  neutral: 'Neutral',
  negative: 'Negative',
};

export const ANALYSIS_STATUS_LABELS: Record<AnalysisStatus, string> = {
  pending: 'Analyzing…',
  completed: 'Analyzed',
  failed: 'Analysis failed',
  skipped: 'No sentiment',
};

export const SOURCE_LABELS: Record<ResponseSource, string> = {
  link: 'Link',
  qr: 'QR code',
};

export const DEFAULT_PAGE_SIZE = 20;
