import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../../../components/ui/Icon'
import {
  fetchCaixaRobotLive,
  sendCaixaRobotLiveInput,
  type CaixaRobotLiveInput,
  type CaixaRobotLiveView,
} from '../lib/caixaRegistrationApi'
import { describeLive } from '../lib/robotMachines'
import { RobotMachineInstaller } from './RobotMachineInstaller'
import { RobotMachinePicker } from './RobotMachinePicker'

const SPECIAL_KEYS = ['Enter', 'Tab', 'Backspace', 'Escape', 'ArrowDown', 'ArrowUp'] as const
type SpecialKey = (typeof SPECIAL_KEYS)[number]

/**
 * Janela do robô CAIXA ao vivo: o admin vê a tela do robô, clica e digita nela
 * para entrar no CAIXA Aqui com o próprio operador, de qualquer computador ou
 * celular. A senha vai direto para a tela da Caixa; o site não guarda nada.
 */
export function CaixaRobotLiveModal({ userId, onClose }: { userId: string; onClose: () => void }) {
  const [live, setLive] = useState<CaixaRobotLiveView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [hidden, setHidden] = useState(true)
  const pendingText = useRef('')
  const flushTimer = useRef<number | null>(null)

  useEffect(() => {
    let active = true

    const load = async () => {
      try {
        const next = await fetchCaixaRobotLive(userId)
        if (active) {
          setLive(next)
          setError(null)
        }
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Não foi possível ver a tela do robô.')
        }
      }
    }

    void load()
    const timer = window.setInterval(() => void load(), 700)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [userId])

  const machineId = live?.machine?.id
  const machines = live?.machines ?? []

  const send = useCallback(
    async (input: CaixaRobotLiveInput) => {
      try {
        await sendCaixaRobotLiveInput(userId, input, machineId)
        setError(null)
      } catch (sendError) {
        setError(sendError instanceof Error ? sendError.message : 'O robô não recebeu o comando.')
      }
    },
    [machineId, userId],
  )

  // Trocou o computador: o que estava digitado (pode ser senha) não vai para a outra tela.
  useEffect(() => {
    if (flushTimer.current) window.clearTimeout(flushTimer.current)
    flushTimer.current = null
    pendingText.current = ''
    setTyped('')
  }, [machineId])

  // Letras digitadas direto na tela vão juntas (menos chamadas).
  const flushText = useCallback(() => {
    flushTimer.current = null
    const text = pendingText.current
    pendingText.current = ''
    if (text) void send({ type: 'text', text })
  }, [send])

  const pressKey = useCallback(
    (key: SpecialKey) => {
      if (flushTimer.current) {
        window.clearTimeout(flushTimer.current)
      }
      flushText()
      void send({ type: 'key', key })
    },
    [flushText, send],
  )

  useEffect(() => () => {
    if (flushTimer.current) window.clearTimeout(flushTimer.current)
  }, [])

  const frame = live?.frame ?? null

  const onScreenClick = (event: MouseEvent<HTMLImageElement>) => {
    if (!frame) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * frame.width
    const y = ((event.clientY - rect.top) / rect.height) * frame.height
    event.currentTarget.parentElement?.focus()
    void send({ type: 'click', x, y })
  }

  const onScreenKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return

    if ((SPECIAL_KEYS as readonly string[]).includes(event.key)) {
      event.preventDefault()
      pressKey(event.key as SpecialKey)
      return
    }

    if (event.key.length === 1) {
      event.preventDefault()
      pendingText.current += event.key
      if (flushTimer.current) window.clearTimeout(flushTimer.current)
      flushTimer.current = window.setTimeout(flushText, 200)
    }
  }

  const sendTyped = () => {
    if (!typed) return
    void send({ type: 'text', text: typed })
    setTyped('')
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#131b2e]/55 p-2 backdrop-blur-[2px] sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="caixa-robot-live-title"
        className="flex max-h-[96vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest shadow-[0px_24px_60px_rgba(0,0,0,0.25)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-outline-variant px-5 py-4">
          <div>
            <h2 id="caixa-robot-live-title" className="text-headline-md font-semibold text-on-surface">
              Entrar no CAIXA Aqui
            </h2>
            <p className="mt-1 text-body-sm text-on-surface-variant">{describeLive(live)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface"
            aria-label="Fechar a tela do robô"
          >
            <Icon name="close" size={22} />
          </button>
        </header>

        <div className="overflow-y-auto p-3 sm:p-5">
          {(machines.length > 1 || machines.some((item) => item.ownKey || !item.active)) && (
            <RobotMachinePicker userId={userId} machines={machines} onChange={setLive} />
          )}
          {live?.canAddMachine && <RobotMachineInstaller userId={userId} />}

          <div
            tabIndex={0}
            onKeyDown={onScreenKeyDown}
            className="relative overflow-hidden rounded-xl border border-outline-variant bg-surface outline-none focus:ring-2 focus:ring-primary"
            title="Clique na tela e digite normalmente"
          >
            {frame ? (
              <img
                src={`data:image/jpeg;base64,${frame.image}`}
                alt="Tela do robô no CAIXA Aqui"
                onClick={onScreenClick}
                draggable={false}
                className="block h-auto w-full cursor-pointer select-none"
              />
            ) : (
              <div className="flex aspect-video items-center justify-center text-body-sm text-on-surface-variant">
                {live && !live.robotConnected ? 'Robô desligado.' : 'Carregando a tela do robô…'}
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-outline-variant bg-surface px-3 py-2">
              <input
                type={hidden ? 'password' : 'text'}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    sendTyped()
                  }
                }}
                autoComplete="off"
                placeholder="Digitar no campo selecionado (celular)"
                className="w-full bg-transparent text-body-md text-on-surface outline-none"
              />
              <button
                type="button"
                onClick={() => setHidden((value) => !value)}
                className="text-on-surface-variant"
                aria-label={hidden ? 'Mostrar o texto' : 'Esconder o texto'}
              >
                <Icon name={hidden ? 'visibility' : 'visibility_off'} size={18} />
              </button>
            </label>
            <button
              type="button"
              onClick={sendTyped}
              className="rounded-lg bg-primary px-3 py-2 text-label-md font-semibold text-on-primary transition-colors hover:bg-primary-container"
            >
              Digitar
            </button>
            {(['Tab', 'Enter', 'Backspace'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => pressKey(key)}
                className="rounded-lg border border-outline px-3 py-2 text-label-md font-semibold text-on-surface-variant transition-colors hover:bg-surface-container"
              >
                {key === 'Backspace' ? 'Apagar' : key}
              </button>
            ))}
            <button
              type="button"
              onClick={() => void send({ type: 'reload' })}
              className="rounded-lg border border-outline px-3 py-2 text-label-md font-semibold text-on-surface-variant transition-colors hover:bg-surface-container"
            >
              Recarregar
            </button>
          </div>

          <p className="mt-3 text-body-sm text-on-surface-variant">
            Clique no campo da tela e digite (no computador, pode digitar direto com a tela selecionada). A senha vai
            direto para a Caixa: o site não guarda nada. Depois de entrar, pode fechar esta janela; o robô continua
            logado com o seu operador.
          </p>
          {error && <p className="mt-2 text-body-sm font-semibold text-error">{error}</p>}
        </div>
      </section>
    </div>,
    document.body,
  )
}
