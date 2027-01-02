import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { COMPANY, PRIVACY_PATH } from '../lib/company'

type AuthShellProps = {
  children: ReactNode
}

export function AuthShell({ children }: AuthShellProps) {
  return (
    <div className="flex min-h-screen flex-col font-sans text-body-md text-on-surface">
      <main className="flex grow items-center justify-center px-4 py-12">
        {children}
      </main>
      <footer className="w-full space-y-1 px-4 py-6 text-center">
        <p className="text-body-sm text-secondary opacity-70">
          © {new Date().getFullYear()} Effectus. Todos os direitos reservados.
        </p>
        <p className="text-body-sm text-secondary opacity-70">
          {COMPANY.legalName} · CNPJ {COMPANY.cnpj}
        </p>
        <Link to={PRIVACY_PATH} className="inline-block text-body-sm font-semibold text-primary hover:underline">
          Política de Privacidade
        </Link>
      </footer>
    </div>
  )
}
