import { api } from './api';
import type {
  AnalyzePendingResult,
  FormOut,
  Paginated,
  ResponseDetail,
  ResponseListParams,
  ResponseSummary,
  SentimentOut,
} from '../types';

/** Drop undefined / empty-string params so they are not sent as `?q=`. */
function cleanParams<T extends object>(params: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  ) as Partial<T>;
}

/** GET /forms/{form_id}/responses */
export async function listResponses(
  formId: number,
  params: ResponseListParams = {},
): Promise<Paginated<ResponseSummary>> {
  const { data } = await api.get<Paginated<ResponseSummary>>(`/forms/${formId}/responses`, {
    params: cleanParams(params),
  });
  return data;
}

/** GET /responses/{response_id} */
export async function getResponse(responseId: number): Promise<ResponseDetail> {
  const { data } = await api.get<ResponseDetail>(`/responses/${responseId}`);
  return data;
}

/** DELETE /responses/{response_id} */
export async function deleteResponse(responseId: number): Promise<void> {
  await api.delete(`/responses/${responseId}`);
}

/** POST /responses/{response_id}/analyze — resets to pending and re-runs analysis. */
export async function analyzeResponse(responseId: number): Promise<SentimentOut> {
  const { data } = await api.post<SentimentOut>(`/responses/${responseId}/analyze`);
  return data;
}

/** POST /forms/{form_id}/analyze-pending — re-queues pending/failed analyses. */
export async function analyzePending(formId: number): Promise<AnalyzePendingResult> {
  const { data } = await api.post<AnalyzePendingResult>(`/forms/${formId}/analyze-pending`);
  return data;
}

/** GET /forms/{form_id} — used for the inbox header (form title). */
export async function getInboxForm(formId: number): Promise<FormOut> {
  const { data } = await api.get<FormOut>(`/forms/${formId}`);
  return data;
}
