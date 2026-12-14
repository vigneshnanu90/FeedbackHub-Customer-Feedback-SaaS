import { describe, expect, it } from 'vitest';
import {
  buildSubmission,
  hasErrors,
  validateAnswer,
  validateSubmission,
} from '../components/public/validation';
import type { QuestionOut } from '../types';

let nextId = 1;
function q(type: QuestionOut['type'], overrides: Partial<QuestionOut> = {}): QuestionOut {
  const id = nextId++;
  return {
    id,
    type,
    label: `Q${id}`,
    help_text: null,
    is_required: false,
    choices: type === 'single_choice' || type === 'multiple_choice' ? ['A', 'B', 'C'] : null,
    scale_max: type === 'rating' ? 5 : null,
    position: id,
    ...overrides,
  };
}

const nobody = { name: '', email: '' };

describe('validateAnswer', () => {
  it('requires answers to required questions (empty string/array/null)', () => {
    expect(validateAnswer(q('short_text', { is_required: true }), '   ')).toBe('This question is required');
    expect(validateAnswer(q('multiple_choice', { is_required: true }), [])).toBe('This question is required');
    expect(validateAnswer(q('nps', { is_required: true }), null)).toBe('This question is required');
    expect(validateAnswer(q('nps', { is_required: true }), undefined)).toBe('This question is required');
    expect(validateAnswer(q('nps'), null)).toBeNull();
  });

  it('checks rating bounds against scale_max', () => {
    const rating = q('rating', { scale_max: 7 });
    expect(validateAnswer(rating, 7)).toBeNull();
    expect(validateAnswer(rating, 8)).toBe('Choose a rating between 1 and 7');
    expect(validateAnswer(rating, 0)).toMatch(/between 1 and 7/);
    expect(validateAnswer(rating, 2.5)).toMatch(/between/);
    expect(validateAnswer(q('rating', { scale_max: null }), 6)).toBe('Choose a rating between 1 and 5');
  });

  it('checks NPS 0..10', () => {
    const nps = q('nps');
    expect(validateAnswer(nps, 0)).toBeNull();
    expect(validateAnswer(nps, 10)).toBeNull();
    expect(validateAnswer(nps, 11)).toBe('Choose a score between 0 and 10');
    expect(validateAnswer(nps, -1)).toMatch(/0 and 10/);
  });

  it('checks text length limits', () => {
    expect(validateAnswer(q('short_text'), 'x'.repeat(500))).toBeNull();
    expect(validateAnswer(q('short_text'), 'x'.repeat(501))).toMatch(/500/);
    expect(validateAnswer(q('long_text'), 'x'.repeat(5000))).toBeNull();
    expect(validateAnswer(q('long_text'), 'x'.repeat(5001))).toMatch(/5000/);
    expect(validateAnswer(q('short_text'), 5)).toMatch(/500/);
  });

  it('checks choices', () => {
    expect(validateAnswer(q('single_choice'), 'B')).toBeNull();
    expect(validateAnswer(q('single_choice'), 'Z')).toBe('Choose one option');
    expect(validateAnswer(q('multiple_choice'), ['A', 'C'])).toBeNull();
    expect(validateAnswer(q('multiple_choice'), ['A', 'Z'])).toBe('Choose valid options');
    expect(validateAnswer(q('multiple_choice'), 'A')).toBe('Choose valid options');
  });
});

describe('validateSubmission', () => {
  it('collects per-question errors keyed by id plus respondent errors', () => {
    const required = q('nps', { is_required: true });
    const rating = q('rating');
    const optional = q('long_text');
    const errors = validateSubmission([required, rating, optional], { [rating.id]: 9 }, {
      name: 'n'.repeat(121),
      email: 'not-an-email',
    });
    expect(errors.answers).toEqual({
      [required.id]: 'This question is required',
      [rating.id]: 'Choose a rating between 1 and 5',
    });
    expect(errors.name).toMatch(/120/);
    expect(errors.email).toBe('Enter a valid email address');
    expect(hasErrors(errors)).toBe(true);
  });

  it('passes a valid submission; email is optional', () => {
    const nps = q('nps', { is_required: true });
    expect(hasErrors(validateSubmission([nps], { [nps.id]: 8 }, nobody))).toBe(false);
    expect(hasErrors(validateSubmission([nps], { [nps.id]: 8 }, { name: 'Jo', email: ' jo@example.com ' }))).toBe(
      false,
    );
    expect(validateSubmission([nps], { [nps.id]: 8 }, { name: '', email: `${'a'.repeat(250)}@x.com` }).email).toBe(
      'Enter a valid email address',
    );
  });
});

describe('buildSubmission', () => {
  it('maps values to the right fields and omits empty optional answers', () => {
    const rating = q('rating');
    const nps = q('nps');
    const short = q('short_text');
    const long = q('long_text');
    const single = q('single_choice');
    const multi = q('multiple_choice');
    const skipped = q('short_text');
    const body = buildSubmission(
      [rating, nps, short, long, single, multi, skipped],
      {
        [rating.id]: 4,
        [nps.id]: 0,
        [short.id]: '  Paris  ',
        [long.id]: 'Great',
        [single.id]: 'B',
        [multi.id]: ['A', 'C'],
        [skipped.id]: '   ',
      },
      { name: '  Jo ', email: '' },
    );
    expect(body).toEqual({
      respondent_name: 'Jo',
      respondent_email: null,
      answers: [
        { question_id: rating.id, value_number: 4 },
        { question_id: nps.id, value_number: 0 },
        { question_id: short.id, value_text: 'Paris' },
        { question_id: long.id, value_text: 'Great' },
        { question_id: single.id, value_text: 'B' },
        { question_id: multi.id, value_choices: ['A', 'C'] },
      ],
    });
  });
});
