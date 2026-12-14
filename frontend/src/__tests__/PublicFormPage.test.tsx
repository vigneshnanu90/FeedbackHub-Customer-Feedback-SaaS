import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route } from 'react-router-dom';
import PublicFormPage from '../pages/PublicFormPage';
import { getPublicForm, submitPublicResponse } from '../services/public';
import type { PublicForm } from '../types';
import { LocationProbe, axiosError, renderWithProviders } from './utils';

vi.mock('../services/public', () => ({
  getPublicForm: vi.fn(),
  submitPublicResponse: vi.fn(),
}));

const getPublicFormMock = vi.mocked(getPublicForm);
const submitMock = vi.mocked(submitPublicResponse);

const FORM: PublicForm = {
  slug: 'abc123',
  title: 'Coffee Shop Survey',
  description: 'Tell us about your visit',
  logo_url: null,
  thank_you_message: 'Thanks a latte!',
  questions: [
    { id: 1, type: 'nps', label: 'How likely are you to recommend us?', help_text: null, is_required: true, choices: null, scale_max: null, position: 0 },
    { id: 2, type: 'rating', label: 'Rate the coffee', help_text: 'Be honest', is_required: false, choices: null, scale_max: 5, position: 1 },
    { id: 3, type: 'long_text', label: 'Anything else?', help_text: null, is_required: false, choices: null, scale_max: null, position: 2 },
    { id: 4, type: 'single_choice', label: 'Visit type', help_text: null, is_required: false, choices: ['Dine in', 'Takeaway'], scale_max: null, position: 3 },
    { id: 5, type: 'multiple_choice', label: 'What did you order?', help_text: null, is_required: false, choices: ['Coffee', 'Cake'], scale_max: null, position: 4 },
  ],
};

function renderPage(route = '/f/abc123') {
  return renderWithProviders(<PublicFormPage />, {
    route,
    path: '/f/:slug',
    routes: <Route path="/f/:slug/thanks" element={<LocationProbe />} />,
  });
}

describe('PublicFormPage', () => {
  beforeEach(() => {
    getPublicFormMock.mockReset();
    submitMock.mockReset();
  });

  it('renders the form title, description and every question', async () => {
    getPublicFormMock.mockResolvedValue(FORM);
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Coffee Shop Survey' })).toBeInTheDocument();
    expect(getPublicFormMock).toHaveBeenCalledWith('abc123');
    expect(screen.getByText('Tell us about your visit')).toBeInTheDocument();
    for (const question of FORM.questions) {
      expect(screen.getByText(question.label)).toBeInTheDocument();
    }
    expect(screen.getByText('Be honest')).toBeInTheDocument();
    expect(screen.getAllByRole('radio', { name: /out of 10/ })).toHaveLength(11);
    expect(screen.getByLabelText('Takeaway')).toBeInTheDocument();
    expect(screen.getByLabelText('Cake')).toBeInTheDocument();
  });

  it('shows the closed state for a 410', async () => {
    getPublicFormMock.mockRejectedValue(axiosError(410, { detail: 'This form is no longer accepting responses' }));
    renderPage();
    expect(await screen.findByText('This form is closed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit feedback/i })).not.toBeInTheDocument();
  });

  it('shows the not-found state for a 404', async () => {
    getPublicFormMock.mockRejectedValue(axiosError(404, { detail: 'Form not found' }));
    renderPage();
    expect(await screen.findByText('Form not found')).toBeInTheDocument();
  });

  it('shows a retryable error for other failures (after the hook\'s single automatic retry)', async () => {
    getPublicFormMock
      .mockRejectedValueOnce(axiosError(500, {}))
      .mockRejectedValueOnce(axiosError(500, {}))
      .mockResolvedValueOnce(FORM);
    renderPage();
    expect(await screen.findByText('Could not load the form', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(getPublicFormMock).toHaveBeenCalledTimes(2);
    await userEvent.setup().click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByRole('heading', { name: 'Coffee Shop Survey' })).toBeInTheDocument();
  });

  it('blocks submission when a required question is unanswered', async () => {
    getPublicFormMock.mockResolvedValue(FORM);
    renderPage();
    await screen.findByRole('heading', { name: 'Coffee Shop Survey' });
    await userEvent.setup().click(screen.getByRole('button', { name: /submit feedback/i }));
    expect(await screen.findByText('This question is required')).toBeInTheDocument();
    expect(screen.getByText(/please fix 1 highlighted field/i)).toBeInTheDocument();
    expect(submitMock).not.toHaveBeenCalled();
  });

  it('submits answers with src=qr and navigates to the thank-you page', async () => {
    getPublicFormMock.mockResolvedValue(FORM);
    submitMock.mockResolvedValue({ id: 99, thank_you_message: 'Thanks a latte!' });
    const user = userEvent.setup();
    renderPage('/f/abc123?src=qr');
    await screen.findByRole('heading', { name: 'Coffee Shop Survey' });

    await user.click(screen.getByRole('radio', { name: '9 out of 10' }));
    await user.type(screen.getByPlaceholderText('Tell us more…'), '  Great flat white  ');
    await user.click(screen.getByLabelText('Takeaway'));
    await user.click(screen.getByLabelText('Coffee'));
    await user.click(screen.getByLabelText('Cake'));
    await user.type(screen.getByLabelText('Name'), 'Jo');
    await user.click(screen.getByRole('button', { name: /submit feedback/i }));

    await waitFor(() => expect(submitMock).toHaveBeenCalledTimes(1));
    expect(submitMock).toHaveBeenCalledWith(
      'abc123',
      {
        respondent_name: 'Jo',
        respondent_email: null,
        answers: [
          { question_id: 1, value_number: 9 },
          { question_id: 3, value_text: 'Great flat white' },
          { question_id: 4, value_text: 'Takeaway' },
          { question_id: 5, value_choices: ['Coffee', 'Cake'] },
        ],
      },
      'qr',
    );
    expect(await screen.findByTestId('location')).toHaveTextContent('/f/abc123/thanks');
  });

  it('shows an inline error when submission is rate limited', async () => {
    getPublicFormMock.mockResolvedValue(FORM);
    submitMock.mockRejectedValue(axiosError(429, { detail: 'Rate limit exceeded' }));
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('heading', { name: 'Coffee Shop Survey' });
    await user.click(screen.getByRole('radio', { name: '3 out of 10' }));
    await user.type(screen.getByLabelText('Email'), 'bad-email');
    await user.click(screen.getByRole('button', { name: /submit feedback/i }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
    expect(submitMock).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Email'));
    await user.click(screen.getByRole('button', { name: /submit feedback/i }));
    expect(await screen.findByText(/sending responses too quickly/i)).toBeInTheDocument();
    expect(submitMock.mock.calls[0][2]).toBeUndefined();
  });
});
