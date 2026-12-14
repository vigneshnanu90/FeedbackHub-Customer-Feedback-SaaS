/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the API server, e.g. http://localhost:8000 (without /api/v1). */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
