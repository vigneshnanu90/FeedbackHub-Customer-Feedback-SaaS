import type { AnswerIn, QuestionOut, SubmitResponseIn } from '../../types';
import { DEFAULT_RATING_SCALE } from '../../lib/constants';

/** Value held in form state for one question. */
export type AnswerValue = number | string | string[] | null;
export type AnswerValues = Record<number, AnswerValue>;

export const SHORT_TEXT_MAX = 500;
export const LONG_TEXT_MAX = 5000;
export const NAME_MAX = 120;
export const EMAIL_MAX = 255;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isEmpty(value: AnswerValue | undefined): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** Validate one answer against the contract rules. Returns an error message or null. */
export function validateAnswer(question: QuestionOut, value: AnswerValue | undefined): string | null {
  if (isEmpty(value)) {
    return question.is_required ? 'This question is required' : null;
  }
  switch (question.type) {
    case 'rating': {
      const max = question.scale_max ?? DEFAULT_RATING_SCALE;
      return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max
        ? null
        : `Choose a rating between 1 and ${max}`;
    }
    case 'nps':
      return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 10
        ? null
        : 'Choose a score between 0 and 10';
    case 'short_text':
      return typeof value === 'string' && value.length <= SHORT_TEXT_MAX
        ? null
        : `Keep your answer under ${SHORT_TEXT_MAX} characters`;
    case 'long_text':
      return typeof value === 'string' && value.length <= LONG_TEXT_MAX
        ? null
        : `Keep your answer under ${LONG_TEXT_MAX} characters`;
    case 'single_choice':
      return typeof value === 'string' && (question.choices ?? []).includes(value) ? null : 'Choose one option';
    case 'multiple_choice': {
      const choices = question.choices ?? [];
      return Array.isArray(value) && value.every((v) => choices.includes(v)) ? null : 'Choose valid options';
    }
    default:
      return null;
  }
}

export interface RespondentInfo {
  name: string;
  email: string;
}

export interface ValidationErrors {
  answers: Record<number, string>;
  name?: string;
  email?: string;
}

export function validateSubmission(
  questions: QuestionOut[],
  values: AnswerValues,
  respondent: RespondentInfo,
): ValidationErrors {
  const errors: ValidationErrors = { answers: {} };
  for (const question of questions) {
    const message = validateAnswer(question, values[question.id]);
    if (message) errors.answers[question.id] = message;
  }
  if (respondent.name.trim().length > NAME_MAX) errors.name = `Name must be at most ${NAME_MAX} characters`;
  const email = respondent.email.trim();
  if (email && (email.length > EMAIL_MAX || !EMAIL_RE.test(email))) errors.email = 'Enter a valid email address';
  return errors;
}

export function hasErrors(errors: ValidationErrors): boolean {
  return Object.keys(errors.answers).length > 0 || Boolean(errors.name) || Boolean(errors.email);
}

/** Build the POST body; empty optional answers are omitted. */
export function buildSubmission(
  questions: QuestionOut[],
  values: AnswerValues,
  respondent: RespondentInfo,
): SubmitResponseIn {
  const answers: AnswerIn[] = [];
  for (const question of questions) {
    const value = values[question.id];
    if (isEmpty(value)) continue;
    if (question.type === 'rating' || question.type === 'nps') {
      if (typeof value === 'number') answers.push({ question_id: question.id, value_number: value });
    } else if (question.type === 'multiple_choice') {
      if (Array.isArray(value)) answers.push({ question_id: question.id, value_choices: value });
    } else if (typeof value === 'string') {
      const text = question.type === 'single_choice' ? value : value.trim();
      answers.push({ question_id: question.id, value_text: text });
    }
  }
  const name = respondent.name.trim();
  const email = respondent.email.trim();
  return {
    respondent_name: name || null,
    respondent_email: email || null,
    answers,
  };
}
