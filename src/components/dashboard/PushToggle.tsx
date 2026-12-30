import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { disablePush, enablePush, readPushState, type PushState } from '../../lib/pushNotices'
import { Icon } from '../ui/Icon'

/** No sino do celular: ligar e desligar os avisos na tela do aparelho. */
export function PushToggle() {
  const [state, setState] = useState<PushState>('unsupported')
  const [isBusy, setIsBusy] = useState(false)

  useEffect(() => {
    let isCurrent = true
    readPushState()
      .then((next) => isCurrent && setState(next))
      .catch(() => undefined)
    return () => {
      isCurrent = false
    }
  }, [])

  if (state === 'unsupported') return null

  async function run(action: () => Promise<PushState>) {
    setIsBusy(true)
    try {
      setState(await action())
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não consegui mudar os avisos. Tente de novo.')
    } finally {
      setIsBusy(false)
    }
  }

  if (state === 'on') {
    return (
      <div className="flex items-center justify-between gap-3 border-b border-outline-variant px-4 py-2 text-body-sm text-on-surface-variant">
        <span className="flex items-center gap-2">
          <Icon name="check_circle" size={18} className="text-emerald-600" />
          Avisos ligados neste celular
        </span>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void run(disablePush)}
          className="min-h-11 px-2 font-semibold text-primary disabled:opacity-50"
        >
          Desligar
        </button>
      </div>
    )
  }

  return (
    <div className="border-b border-outline-variant bg-primary/5 px-4 py-3 text-body-sm text-on-surface-variant">
      <p className="text-label-md font-semibold text-on-surface">Receba os avisos na tela do celular</p>
      {state === 'needs-install' ? (
        <p className="mt-1">
          No iPhone, primeiro abra este site no Safari, toque em compartilhar e em{' '}
          <strong>Adicionar à Tela de Início</strong>. Depois abra o Effectus pelo ícone e volte aqui.
        </p>
      ) : state === 'blocked' ? (
        <p className="mt-1">
          Os avisos do Effectus estão bloqueados neste celular. Libere em <strong>Notificações</strong>, nos ajustes do
          aparelho ou do navegador, e volte aqui.
        </p>
      ) : (
        <>
          <p className="mt-1">Mudança de situação, documento faltando e comentário novo, mesmo com o site fechado.</p>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void run(enablePush)}
            className="mt-3 min-h-12 w-full rounded-xl bg-primary px-4 text-label-md font-semibold text-on-primary disabled:opacity-50"
          >
            {isBusy ? 'Ativando...' : 'Ativar avisos'}
          </button>
        </>
      )}
    </div>
  )
}
