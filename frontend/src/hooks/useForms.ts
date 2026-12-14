import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notifications } from '@mantine/notifications';
import { getErrorMessage } from '../services/api';
import {
  createForm,
  deleteForm,
  duplicateForm,
  getForm,
  getFormOverviewStats,
  listForms,
  listRecentFormResponses,
  setFormStatus,
  updateForm,
} from '../services/forms';
import type { FormCreate, FormListParams, FormOut, FormUpdate } from '../types';
import { responseKeys } from './useResponses';

/** Analytics (dashboard KPIs, charts, form pickers) depend on the set of forms and their questions. */
export const analyticsKey = ['analytics'] as const;

/** Query keys — everything form-related lives under ['forms', ...]. */
export const formKeys = {
  all: ['forms'] as const,
  lists: () => ['forms', 'list'] as const,
  list: (params: FormListParams) => ['forms', 'list', params] as const,
  detail: (formId: number) => ['forms', 'detail', formId] as const,
  recentResponses: (formId: number, pageSize: number) => ['forms', 'detail', formId, 'responses', pageSize] as const,
  stats: (formId: number) => ['forms', 'detail', formId, 'stats'] as const,
};

function notifyError(title: string, err: unknown): void {
  notifications.show({ color: 'red', title, message: getErrorMessage(err) });
}

/** Paginated list of the current user's forms. */
export function useFormsList(params: FormListParams) {
  return useQuery({
    queryKey: formKeys.list(params),
    queryFn: () => listForms(params),
    placeholderData: keepPreviousData,
  });
}

/** A single form with its questions. Disabled when `formId` is not a valid number. */
export function useFormDetail(formId: number | null) {
  return useQuery({
    queryKey: formKeys.detail(formId ?? 0),
    queryFn: () => getForm(formId as number),
    enabled: formId !== null && Number.isFinite(formId),
  });
}

/** Most recent responses of a form (for the overview page). */
export function useRecentResponses(formId: number | null, pageSize = 5) {
  return useQuery({
    queryKey: formKeys.recentResponses(formId ?? 0, pageSize),
    queryFn: () => listRecentFormResponses(formId as number, pageSize),
    enabled: formId !== null && Number.isFinite(formId),
  });
}

/** Last-30-days KPIs for a form (analytics overview filtered by form). */
export function useFormStats(formId: number | null) {
  return useQuery({
    queryKey: formKeys.stats(formId ?? 0),
    queryFn: () => getFormOverviewStats(formId as number),
    enabled: formId !== null && Number.isFinite(formId),
    retry: false,
  });
}

export function useCreateForm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: FormCreate) => createForm(payload),
    onSuccess: (form: FormOut) => {
      queryClient.setQueryData(formKeys.detail(form.id), form);
      void queryClient.invalidateQueries({ queryKey: formKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: analyticsKey });
      notifications.show({ color: 'teal', title: 'Form created', message: `"${form.title}" is ready to share.` });
    },
    onError: (err: unknown) => notifyError('Could not create form', err),
  });
}

export function useUpdateForm(formId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: FormUpdate) => updateForm(formId, payload),
    onSuccess: (form: FormOut) => {
      queryClient.setQueryData(formKeys.detail(form.id), form);
      void queryClient.invalidateQueries({ queryKey: formKeys.all });
      void queryClient.invalidateQueries({ queryKey: analyticsKey });
      // Removed questions delete their answers; labels may have changed.
      void queryClient.invalidateQueries({ queryKey: responseKeys.form(form.id) });
      void queryClient.invalidateQueries({ queryKey: responseKeys.formLists(form.id) });
      notifications.show({ color: 'teal', title: 'Form saved', message: 'Your changes are live.' });
    },
    onError: (err: unknown) => notifyError('Could not save form', err),
  });
}

export function useDeleteForm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (formId: number) => deleteForm(formId),
    onSuccess: (_data: void, formId: number) => {
      queryClient.removeQueries({ queryKey: formKeys.detail(formId) });
      queryClient.removeQueries({ queryKey: responseKeys.formLists(formId) });
      queryClient.removeQueries({ queryKey: responseKeys.form(formId) });
      void queryClient.invalidateQueries({ queryKey: formKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: analyticsKey });
      notifications.show({ color: 'teal', title: 'Form deleted', message: 'The form and its responses were removed.' });
    },
    onError: (err: unknown) => notifyError('Could not delete form', err),
  });
}

export function useDuplicateForm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (formId: number) => duplicateForm(formId),
    onSuccess: (form: FormOut) => {
      queryClient.setQueryData(formKeys.detail(form.id), form);
      void queryClient.invalidateQueries({ queryKey: formKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: analyticsKey });
      notifications.show({ color: 'teal', title: 'Form duplicated', message: `Created "${form.title}".` });
    },
    onError: (err: unknown) => notifyError('Could not duplicate form', err),
  });
}

export function useSetFormStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ formId, isActive }: { formId: number; isActive: boolean }) => setFormStatus(formId, isActive),
    onSuccess: (form: FormOut) => {
      queryClient.setQueryData(formKeys.detail(form.id), form);
      void queryClient.invalidateQueries({ queryKey: formKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: analyticsKey });
      void queryClient.invalidateQueries({ queryKey: responseKeys.form(form.id) });
      notifications.show({
        color: form.is_active ? 'teal' : 'gray',
        title: form.is_active ? 'Form reopened' : 'Form closed',
        message: form.is_active ? 'The form is accepting responses again.' : 'The form no longer accepts responses.',
      });
    },
    onError: (err: unknown) => notifyError('Could not change form status', err),
  });
}
