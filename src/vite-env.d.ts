/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
  readonly VITE_FORM_SUBMISSION_API_URL?: string
  readonly VITE_FORM_SUBMISSION_API_KEY?: string
  /** `false` liga a consulta real de certidões; qualquer outro valor usa dados simulados. */
  readonly VITE_CERTIDOES_MOCK?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
