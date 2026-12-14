import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { useDeleteForm, useSetFormStatus, useUpdateForm } from '../hooks/useForms';
import { responseKeys } from '../hooks/useResponses';
import api from '../services/api';
import type { FormOut } from '../types';
import { createTestQueryClient } from './utils';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const FORM = { id: 3, title: 'T', is_active: false, questions: [] } as unknown as FormOut;

function setup() {
  const queryClient = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
  return { queryClient, wrapper, invalidate };
}

function invalidatedKeys(spy: { mock: { calls: unknown[][] } }): unknown[] {
  return spy.mock.calls.map((call: unknown[]) => (call[0] as { queryKey: unknown }).queryKey);
}

describe('form mutations keep dependent caches fresh', () => {
  afterEach(() => vi.restoreAllMocks());

  it('delete removes cached response lists and invalidates analytics', async () => {
    vi.spyOn(api, 'delete').mockResolvedValue({ data: undefined });
    const { queryClient, wrapper, invalidate } = setup();
    queryClient.setQueryData(responseKeys.list(3, { page: 1 }), { items: [], total: 0 });
    queryClient.setQueryData(responseKeys.list(4, { page: 1 }), { items: [], total: 0 });
    const { result } = renderHook(() => useDeleteForm(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync(3);
    });
    expect(queryClient.getQueryData(responseKeys.list(3, { page: 1 }))).toBeUndefined();
    expect(queryClient.getQueryData(responseKeys.list(4, { page: 1 }))).toBeDefined();
    expect(invalidatedKeys(invalidate)).toContainEqual(['analytics']);
  });

  it('update invalidates analytics and the inbox header', async () => {
    vi.spyOn(api, 'put').mockResolvedValue({ data: FORM });
    const { wrapper, invalidate } = setup();
    const { result } = renderHook(() => useUpdateForm(3), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ title: 'T', description: null, thank_you_message: 'x', questions: [] });
    });
    const keys = invalidatedKeys(invalidate);
    expect(keys).toContainEqual(['analytics']);
    expect(keys).toContainEqual(responseKeys.form(3));
  });

  it('status change invalidates analytics and the inbox header', async () => {
    vi.spyOn(api, 'patch').mockResolvedValue({ data: FORM });
    const { wrapper, invalidate } = setup();
    const { result } = renderHook(() => useSetFormStatus(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ formId: 3, isActive: false });
    });
    const keys = invalidatedKeys(invalidate);
    expect(keys).toContainEqual(['analytics']);
    expect(keys).toContainEqual(responseKeys.form(3));
  });
});
