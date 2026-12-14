import { describe, expect, it } from 'vitest';
import { getErrorMessage, getErrorStatus } from '../services/api';
import { axiosError, networkError } from './utils';

describe('getErrorMessage', () => {
  it('returns a string detail from the API', () => {
    expect(getErrorMessage(axiosError(409, { detail: 'An account with this email already exists' }))).toBe(
      'An account with this email already exists',
    );
  });

  it('joins FastAPI 422 validation arrays, dropping body/query and "Value error, "', () => {
    const err = axiosError(422, {
      detail: [
        { loc: ['body', 'password'], msg: 'String should have at least 8 characters', type: 'string_too_short' },
        { loc: ['body', 'questions', 0, 'choices'], msg: 'Value error, choices must be unique', type: 'value_error' },
        { loc: ['body'], msg: 'Field required', type: 'missing' },
        { nonsense: true },
      ],
    });
    expect(getErrorMessage(err)).toBe(
      'password: String should have at least 8 characters; questions.0.choices: choices must be unique; Field required',
    );
  });

  it('describes network failures', () => {
    expect(getErrorMessage(networkError())).toBe('Unable to reach the server. Check your connection and try again.');
  });

  it('maps 429 and 5xx without a detail', () => {
    expect(getErrorMessage(axiosError(429, {}))).toMatch(/too many requests/i);
    expect(getErrorMessage(axiosError(503, ''))).toMatch(/server encountered an error/i);
  });

  it('falls back to the axios message for other statuses with blank detail', () => {
    expect(getErrorMessage(axiosError(400, { detail: '   ' }))).toBe('Request failed with status code 400');
    expect(getErrorMessage(axiosError(400, { detail: [] }))).toBe('Request failed with status code 400');
  });

  it('handles plain errors, strings and unknown values', () => {
    expect(getErrorMessage(new Error('boom'))).toBe('boom');
    expect(getErrorMessage('plain text')).toBe('plain text');
    expect(getErrorMessage(42)).toBe('Something went wrong. Please try again.');
    expect(getErrorMessage(null, 'Custom fallback')).toBe('Custom fallback');
  });
});

describe('getErrorStatus', () => {
  it('reads the HTTP status of axios errors only', () => {
    expect(getErrorStatus(axiosError(410))).toBe(410);
    expect(getErrorStatus(networkError())).toBeNull();
    expect(getErrorStatus(new Error('x'))).toBeNull();
  });
});
