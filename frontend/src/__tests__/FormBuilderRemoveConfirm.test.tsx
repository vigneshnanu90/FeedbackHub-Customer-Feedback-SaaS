import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Route } from 'react-router-dom';
import { FormBuilder } from '../components/forms/builder/FormBuilder';
import { removedQuestionIds, type DraftForm } from '../components/forms/builder/draft';
import api from '../services/api';
import type { FormOut } from '../types';
import { LocationProbe, renderWithProviders } from './utils';

function existingDraft(): DraftForm {
  return {
    title: 'Cafe survey',
    description: '',
    thank_you_message: 'Thanks!',
    questions: [
      { key: 'a', id: 11, type: 'rating', label: 'Rate us', help_text: '', is_required: true, choices: [], scale_max: 5 },
      { key: 'b', id: 12, type: 'long_text', label: 'Tell us more', help_text: '', is_required: false, choices: [], scale_max: 5 },
    ],
  };
}

const SAVED: FormOut = {
  id: 7,
  title: 'Cafe survey',
  description: null,
  thank_you_message: 'Thanks!',
  slug: 'abc123',
  is_active: true,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  questions: [],
} as unknown as FormOut;

function renderBuilder(formId: number | null = 7) {
  return renderWithProviders(<FormBuilder initialDraft={existingDraft()} formId={formId} />, {
    route: '/forms/7/edit',
    path: '/forms/7/edit',
    routes: <Route path="/forms/:id" element={<LocationProbe />} />,
  });
}

describe('removedQuestionIds', () => {
  it('lists only server questions that were removed', () => {
    const original = existingDraft();
    const current: DraftForm = {
      ...original,
      questions: [original.questions[0], { ...original.questions[1], key: 'new', id: undefined }],
    };
    expect(removedQuestionIds(original, current)).toEqual([12]);
    expect(removedQuestionIds(original, original)).toEqual([]);
  });
});

describe('FormBuilder removing answered questions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('asks for confirmation before saving and only saves after confirming', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({ data: SAVED });
    renderBuilder();

    fireEvent.click(screen.getByRole('button', { name: 'Delete question 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(
      await screen.findByText('Removing 1 question will permanently delete its answers. Continue?'),
    ).toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Remove and save' }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    const [, body] = put.mock.calls[0] as [string, { questions: { id?: number }[] }];
    expect(body.questions.map((q) => q.id)).toEqual([11]);
    expect(await screen.findByTestId('location')).toHaveTextContent('/forms/7');
  });

  it('cancelling keeps the user in the editor without saving', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({ data: SAVED });
    renderBuilder();
    fireEvent.click(screen.getByRole('button', { name: 'Delete question 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByText(/permanently delete/)).not.toBeInTheDocument());
    expect(put).not.toHaveBeenCalled();
  });

  it('saves without confirmation when no existing question was removed', async () => {
    const put = vi.spyOn(api, 'put').mockResolvedValue({ data: SAVED });
    renderBuilder();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/permanently delete/)).not.toBeInTheDocument();
  });
});
