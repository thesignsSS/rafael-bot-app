import { Link } from 'react-router-dom'
import { PRIVACY_PATH } from '../../lib/company'

export function DashboardFooter() {
  return (
    <footer className="mt-12 flex flex-col items-center justify-center gap-4 border-t border-outline-variant py-12 sm:flex-row sm:gap-8">
      <p className="text-body-sm text-on-surface-variant">
        © {new Date().getFullYear()} Effectus. Todos os direitos reservados.
      </p>
      <div className="flex gap-4">
        <Link
          to={PRIVACY_PATH}
          className="text-body-sm text-on-surface-variant transition-colors hover:text-primary"
        >
          Política de Privacidade
        </Link>
        <a
          href="#"
          className="text-body-sm text-on-surface-variant transition-colors hover:text-primary"
        >
          Termos de Uso
        </a>
      </div>
    </footer>
  )
}
