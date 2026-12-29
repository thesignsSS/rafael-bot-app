import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../contexts/auth-context'

export function GuestRoute() {
  const location = useLocation()
  const { session, isLoading } = useAuth()

  if (isLoading) {
    return null
  }

  if (session) {
    // Quem precisou entrar no meio do caminho volta para a tela que ia abrir.
    const redirectTo = (location.state as { redirectTo?: unknown } | null)?.redirectTo
    return <Navigate to={typeof redirectTo === 'string' ? redirectTo : '/'} replace />
  }

  return <Outlet />
}
