import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useDocumentTitle } from '../../../hooks/useDocumentTitle'
import { SESSION_EXPIRED_MARK } from '../../../lib/apiAuth'

export function useLoginPage() {
  useDocumentTitle('Effectus - Login')

  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    try {
      if (window.sessionStorage.getItem(SESSION_EXPIRED_MARK)) {
        window.sessionStorage.removeItem(SESSION_EXPIRED_MARK)
        toast.info('Sessão expirada. Entre de novo no site.')
      }
    } catch {
      // sessionStorage indisponível: segue sem o aviso.
    }
  }, [])

  useEffect(() => {
    const state = location.state as { passwordReset?: boolean } | null
    if (state?.passwordReset) {
      toast.success(
        'Senha redefinida com sucesso. Faça login com sua nova senha.',
      )
      navigate('.', { replace: true, state: {} })
    }
  }, [location.state, navigate])
}
