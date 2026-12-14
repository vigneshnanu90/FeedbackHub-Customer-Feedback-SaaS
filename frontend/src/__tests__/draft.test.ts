import { describe, expect, it } from 'vitest';
import {
  changeQuestionType,
  createQuestion,
  draftFromForm,
  draftToPayload,
  duplicateQuestion,
  emptyDraft,
  questionHasErrors,
  validateDraft,
  type DraftForm,
  type DraftQuestion,
} from '../components/forms/builder/draft';
import type { FormOut } from '../types';

function draftWith(questions: DraftQuestion[], overrides: Partial<DraftForm> = {}): DraftForm {
  return { title: 'My form', description: '', thank_you_message: 'Thanks!', questions, ...overrides };
}

function question(type: DraftQuestion['type'], overrides: Partial<DraftQuestion> = {}): DraftQuestion {
  return { ...createQuestion(type), label: 'A question', ...overrides };
}

describe('createQuestion / emptyDraft', () => {
  it('creates questions with unique keys and type defaults', () => {
    const a = createQuestion('single_choice');
    const b = createQuestion('rating');
    expect(a.key).not.toBe(b.key);
    expect(a.choices).toEqual(['Option 1', 'Option 2']);
    expect(b.choices).toEqual([]);
    expect(b.scale_max).toBe(5);
  });

  it('starts with a required rating and a long text question that validate cleanly', () => {
    const draft = { ...emptyDraft(), title: 'New form' };
    expect(draft.questions.map((q) => q.type)).toEqual(['rating', 'long_text']);
    expect(draft.questions[0].is_required).toBe(true);
    expect(validateDraft(draft)).toEqual({});
  });

  it('changeQuestionType pads choices when switching to a choice type', () => {
    const q = question('short_text');
    expect(changeQuestionType(q, 'multiple_choice').choices).toEqual(['Option 1', 'Option 2']);
    const one = question('single_choice', { choices: ['Keep'] });
    expect(changeQuestionType(one, 'multiple_choice').choices).toEqual(['Keep', 'Option 2']);
    expect(changeQuestionType(question('single_choice', { choices: ['a', 'b', 'c'] }), 'nps').choices).toEqual([
      'a', 'b', 'c',
    ]);
  });

  it('duplicateQuestion drops the server id and copies choices', () => {
    const q = question('single_choice', { id: 9, choices: ['a', 'b'] });
    const copy = duplicateQuestion(q);
    expect(copy.id).toBeUndefined();
    expect(copy.key).not.toBe(q.key);
    expect(copy.choices).toEqual(['a', 'b']);
    expect(copy.choices).not.toBe(q.choices);
  });
});

describe('validateDraft', () => {
  it('requires a title within 200 characters', () => {
    expect(validateDraft(draftWith([question('nps')], { title: '   ' })).title).toBe('Give your form a title');
    expect(validateDraft(draftWith([question('nps')], { title: 'x'.repeat(201) })).title).toMatch(/200/);
    expect(validateDraft(draftWith([question('nps')], { title: 'x'.repeat(200) })).title).toBeUndefined();
  });

  it('limits the thank-you message to 500 characters', () => {
    const errors = validateDraft(draftWith([question('nps')], { thank_you_message: 't'.repeat(501) }));
    expect(errors.thank_you_message).toMatch(/500/);
  });

  it('requires between 1 and 50 questions', () => {
    expect(validateDraft(draftWith([])).questions).toBe('Add at least one question');
    const fifty = Array.from({ length: 50 }, () => question('short_text'));
    expect(validateDraft(draftWith(fifty)).questions).toBeUndefined();
    expect(validateDraft(draftWith([...fifty, question('short_text')])).questions).toMatch(/at most 50/);
  });

  it('validates labels and help text', () => {
    const empty = question('short_text', { label: '  ' });
    const long = question('short_text', { label: 'x'.repeat(301) });
    const help = question('short_text', { help_text: 'h'.repeat(501) });
    const errors = validateDraft(draftWith([empty, long, help]));
    expect(errors[`${empty.key}.label`]).toBe('Question text is required');
    expect(errors[`${long.key}.label`]).toMatch(/300/);
    expect(errors[`${help.key}.help_text`]).toMatch(/500/);
  });

  it.each([
    [2, true],
    [3, false],
    [10, false],
    [11, true],
  ])('rating scale %i -> error=%s', (scale, hasError) => {
    const q = question('rating', { scale_max: scale });
    expect(Boolean(validateDraft(draftWith([q]))[`${q.key}.scale_max`])).toBe(hasError);
  });

  it.each([
    [['only one'], /at least 2/],
    [Array.from({ length: 21 }, (_, i) => `c${i}`), /At most 20/],
    [['a', '  '], /cannot be empty/],
    [['a', 'x'.repeat(101)], /100/],
    [['Same', 'same '], /unique/],
  ])('choice validation %j', (choices, message) => {
    const q = question('multiple_choice', { choices });
    expect(validateDraft(draftWith([q]))[`${q.key}.choices`]).toMatch(message);
  });

  it('accepts valid choices and ignores choices on non-choice types', () => {
    const ok = question('single_choice', { choices: ['Yes', 'No'] });
    const text = question('long_text', { choices: ['ignored'] });
    expect(validateDraft(draftWith([ok, text]))).toEqual({});
  });

  it('questionHasErrors matches by key prefix', () => {
    const bad = question('single_choice', { choices: ['x'] });
    const good = question('nps');
    const errors = validateDraft(draftWith([bad, good]));
    expect(questionHasErrors(errors, bad.key)).toBe(true);
    expect(questionHasErrors(errors, good.key)).toBe(false);
  });
});

describe('draftToPayload', () => {
  it('trims fields, nulls irrelevant settings and keeps ids', () => {
    const payload = draftToPayload(
      draftWith(
        [
          question('rating', { id: 4, label: '  Rate us  ', scale_max: 7, help_text: '  ', choices: ['x'] }),
          question('single_choice', { label: 'Pick', choices: [' a ', 'b'], help_text: ' Choose one ' }),
          question('nps', { label: 'NPS', scale_max: 9 }),
          question('long_text', { label: 'Why' }),
        ],
        { title: '  Title  ', description: '   ', thank_you_message: '   ' },
      ),
    );
    expect(payload).toEqual({
      title: 'Title',
      description: null,
      thank_you_message: 'Thanks for your feedback!',
      questions: [
        { id: 4, type: 'rating', label: 'Rate us', help_text: null, is_required: false, choices: null, scale_max: 7 },
        { type: 'single_choice', label: 'Pick', help_text: 'Choose one', is_required: false, choices: ['a', 'b'], scale_max: null },
        { type: 'nps', label: 'NPS', help_text: null, is_required: false, choices: null, scale_max: null },
        { type: 'long_text', label: 'Why', help_text: null, is_required: false, choices: null, scale_max: null },
      ],
    });
    expect('id' in payload.questions[1]).toBe(false);
  });
});

describe('draftFromForm', () => {
  it('sorts by position and maps nulls to editable defaults (round-trips ids)', () => {
    const form: FormOut = {
      id: 1,
      title: 'T',
      description: null,
      slug: 's',
      thank_you_message: 'Bye',
      logo_url: null,
      is_active: true,
      created_at: '',
      updated_at: '',
      public_url: '',
      questions: [
        { id: 20, type: 'nps', label: 'Second', help_text: null, is_required: false, choices: null, scale_max: null, position: 1 },
        { id: 10, type: 'single_choice', label: 'First', help_text: 'h', is_required: true, choices: ['a', 'b'], scale_max: null, position: 0 },
      ],
    };
    const draft = draftFromForm(form);
    expect(draft.description).toBe('');
    expect(draft.questions.map((q) => q.id)).toEqual([10, 20]);
    expect(draft.questions[1].choices).toEqual([]);
    expect(draft.questions[1].scale_max).toBe(5);
    expect(draftToPayload(draft).questions.map((q) => q.id)).toEqual([10, 20]);
  });
});
