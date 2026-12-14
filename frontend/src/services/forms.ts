import { api } from './api';
import type {
  AnalyticsOverview,
  FormCreate,
  FormListParams,
  FormOut,
  FormSummary,
  FormUpdate,
  Paginated,
  ResponseSummary,
} from '../types';

/** GET /forms — paginated summaries, newest first. */
export async function listForms(params: FormListParams = {}): Promise<Paginated<FormSummary>> {
  const query: FormListParams = { ...params };
  if (!query.search?.trim()) delete query.search;
  const { data } = await api.get<Paginated<FormSummary>>('/forms', { params: query });
  return data;
}

/** GET /forms/{id} */
export async function getForm(formId: number): Promise<FormOut> {
  const { data } = await api.get<FormOut>(`/forms/${formId}`);
  return data;
}

/** POST /forms */
export async function createForm(payload: FormCreate): Promise<FormOut> {
  const { data } = await api.post<FormOut>('/forms', payload);
  return data;
}

/** PUT /forms/{id} — full replace of settings and question set. */
export async function updateForm(formId: number, payload: FormUpdate): Promise<FormOut> {
  const { data } = await api.put<FormOut>(`/forms/${formId}`, payload);
  return data;
}

/** DELETE /forms/{id} */
export async function deleteForm(formId: number): Promise<void> {
  await api.delete(`/forms/${formId}`);
}

/** POST /forms/{id}/duplicate */
export async function duplicateForm(formId: number): Promise<FormOut> {
  const { data } = await api.post<FormOut>(`/forms/${formId}/duplicate`);
  return data;
}

/** PATCH /forms/{id}/status */
export async function setFormStatus(formId: number, isActive: boolean): Promise<FormOut> {
  const { data } = await api.patch<FormOut>(`/forms/${formId}/status`, { is_active: isActive });
  return data;
}

/** GET /forms/{id}/responses — used for the "recent responses" widget on the form overview. */
export async function listRecentFormResponses(formId: number, pageSize = 5): Promise<Paginated<ResponseSummary>> {
  const { data } = await api.get<Paginated<ResponseSummary>>(`/forms/${formId}/responses`, {
    params: { page: 1, page_size: pageSize },
  });
  return data;
}

/** GET /analytics/overview?form_id= — last-30-days KPIs for one form (quick stats). */
export async function getFormOverviewStats(formId: number): Promise<AnalyticsOverview> {
  const { data } = await api.get<AnalyticsOverview>('/analytics/overview', { params: { form_id: formId } });
  return data;
}
