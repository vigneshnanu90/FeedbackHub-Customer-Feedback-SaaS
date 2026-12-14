/* eslint-disable react-refresh/only-export-components -- test helpers module, never hot-reloaded */
import type { ReactElement, ReactNode } from 'react';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import { theme } from '../theme';

export interface RenderOptions {
  /** Initial URL for the MemoryRouter (default "/"). */
  route?: string;
  /** Route pattern the UI is mounted at (e.g. "/f/:slug"); defaults to "*". */
  path?: string;
  /** Extra <Route> elements rendered next to the UI (e.g. redirect targets). */
  routes?: ReactNode;
  /** Wrap in the real AuthProvider (mock `api` calls in the test). */
  withAuth?: boolean;
  queryClient?: QueryClient;
}

export interface RenderWithProvidersResult extends RenderResult {
  queryClient: QueryClient;
}

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}

/** Render with Mantine (app theme), a fresh QueryClient (no retries) and a MemoryRouter. */
export function renderWithProviders(ui: ReactElement, options: RenderOptions = {}): RenderWithProvidersResult {
  const { route = '/', path = '*', routes, withAuth = false } = options;
  const queryClient = options.queryClient ?? createTestQueryClient();
  const content = withAuth ? <AuthProvider>{ui}</AuthProvider> : ui;

  const result = render(
    <MantineProvider theme={theme}>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path={path} element={content} />
            {routes}
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </MantineProvider>,
  );
  return { ...result, queryClient };
}

/** Render only Mantine (for pure presentational components). */
export function renderWithMantine(ui: ReactElement): RenderResult {
  return render(<MantineProvider theme={theme}>{ui}</MantineProvider>);
}

/** Shows the current location; mount it as a route element to assert redirects. */
export function LocationProbe({ label = 'location' }: { label?: string }) {
  const location = useLocation();
  return <div data-testid={label}>{`${location.pathname}${location.search}`}</div>;
}

/** Build an AxiosError carrying an HTTP response (status + JSON body). */
export function axiosError(status: number, data: unknown = {}): AxiosError {
  const config = { headers: new AxiosHeaders(), url: '/test' } as InternalAxiosRequestConfig;
  return new AxiosError(`Request failed with status code ${status}`, 'ERR_BAD_RESPONSE', config, {}, {
    status,
    statusText: String(status),
    data,
    headers: {},
    config,
  });
}

/** Build an AxiosError with no response (network failure). */
export function networkError(): AxiosError {
  const config = { headers: new AxiosHeaders(), url: '/test' } as InternalAxiosRequestConfig;
  return new AxiosError('Network Error', 'ERR_NETWORK', config, {});
}
