/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ENABLE_LLM_EXECUTOR?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

