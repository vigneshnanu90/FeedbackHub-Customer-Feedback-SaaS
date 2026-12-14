import { useMutation, useQuery } from '@tanstack/react-query';
import { getErrorStatus } from '../services/api';
import { getPublicForm, submitPublicResponse } from '../services/public';
import type { ResponseSource, SubmitResponseIn } from '../types';

export const publicFormKey = (slug: string) => ['public-form', slug] as const;

/** Public form definition. 404/410 are terminal states and are never retried. */
export function usePublicForm(slug: string | undefined, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: publicFormKey(slug ?? ''),
    queryFn: () => getPublicForm(slug ?? ''),
    enabled: Boolean(slug) && (options.enabled ?? true),
    staleTime: 60_000,
    retry: (failureCount, error) => {
      const status = getErrorStatus(error);
      if (status !== null && status >= 400 && status < 500) return false;
      return failureCount < 1;
    },
  });
}

export interface SubmitPublicResponseVars {
  body: SubmitResponseIn;
  source?: ResponseSource;
}

/** Submit a response to a public form. Errors are surfaced by the page (inline Alert). */
export function useSubmitPublicResponse(slug: string) {
  return useMutation({
    mutationFn: ({ body, source }: SubmitPublicResponseVars) => submitPublicResponse(slug, body, source),
  });
}
