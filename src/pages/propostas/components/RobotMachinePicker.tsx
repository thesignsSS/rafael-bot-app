import { useState } from 'react'
import { renameRobotMachine, revokeRobotMachine, selectRobotMachine, type CaixaRobotLiveView, type CaixaRobotMachine } from '../lib/caixaRegistrationApi'
import { describeMachine, hasOutdatedMachine, machineVersion } from '../lib/robotMachines'

type Props = {
  userId: string
  machines: CaixaRobotMachine[]
  onChange: (live: CaixaRobotLiveView) => void
}

/** Escolha do computador em que o robô vai trabalhar. Só um trabalha por vez. */
export function RobotMachinePicker({ userId, machines, onChange }: Props) {
  const [confirming, setConfirming] = useState<string | null>(null)
  const [revoking, setRevoking] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const active = machines.find((item) => item.active)

  const run = async (action: () => Promise<CaixaRobotLiveView>) => {
    setSaving(true)
    setError(null)
    try {
      onChange(await action())
      setConfirming(null)
      setRevoking(null)
      setRenaming(null)
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Não foi possível trocar o computador.')
    } finally {
      setSaving(false)
    }
  }

  const choose = (machine: CaixaRobotMachine) => {
    setRenaming(null)
    setRevoking(null)
    // Alguém está logado ou cadastrando no atual: confirma, porque a sessão dele fecha.
    if (active?.online && (active.operator || active.busy) && confirming !== machine.id) {
      setConfirming(machine.id)
      return
    }
    void run(() => selectRobotMachine(userId, machine.id))
  }

  return (
    <div className="mb-4">
      <h3 className="text-label-md font-semibold text-on-surface">Em qual computador entrar?</h3>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {machines.map((machine) => (
          <li
            key={machine.id}
            className={`rounded-xl border p-3 ${machine.active ? 'border-primary bg-primary/5' : 'border-outline-variant bg-surface'}`}
          >
            {renaming?.id === machine.id ? (
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(event) => {
                  event.preventDefault()
                  void run(() => renameRobotMachine(userId, machine.id, renaming.name))
                }}
              >
                <input
                  autoFocus
                  value={renaming.name}
                  maxLength={40}
                  aria-label="Nome do computador"
                  onChange={(event) => setRenaming({ id: machine.id, name: event.target.value })}
                  className="min-w-0 flex-1 rounded-lg border border-outline-variant bg-surface px-2 py-1 text-body-md text-on-surface outline-none focus:border-primary"
                />
                <button type="submit" disabled={saving || !renaming.name.trim()} className="text-label-md font-semibold text-primary disabled:opacity-50">
                  Salvar
                </button>
                <button type="button" onClick={() => setRenaming(null)} className="text-label-md font-semibold text-on-surface-variant">
                  Cancelar
                </button>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-body-md font-semibold text-on-surface">{machine.name}</p>
                  <p className="flex items-center gap-1.5 text-body-sm text-on-surface-variant">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${machine.online ? 'bg-emerald-500' : 'bg-outline'}`} aria-hidden />
                    {describeMachine(machine)}
                  </p>
                  <button
                    type="button"
                    onClick={() => setRenaming({ id: machine.id, name: machine.name })}
                    className="mt-1 text-body-sm font-semibold text-primary pointer-coarse:py-1.5"
                  >
                    Mudar nome
                  </button>
                  {machine.ownKey && (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirming(null)
                        setRevoking(machine.id)
                      }}
                      className="mt-1 ml-4 text-body-sm font-semibold text-error pointer-coarse:py-1.5"
                    >
                      Cancelar acesso
                    </button>
                  )}
                </div>
                {machine.active ? (
                  <span className="shrink-0 rounded-full bg-primary px-3 py-1 text-label-sm font-semibold text-on-primary">Em uso</span>
                ) : (
                  <button
                    type="button"
                    disabled={saving || !machine.online}
                    onClick={() => choose(machine)}
                    className="shrink-0 rounded-lg border border-primary px-3 py-2 text-label-md font-semibold text-primary transition-colors hover:bg-primary/5 disabled:border-outline-variant disabled:text-on-surface-variant disabled:opacity-60"
                  >
                    Usar este
                  </button>
                )}
              </div>
            )}
            {revoking === machine.id && (
              <div className="mt-3 border-t border-outline-variant pt-3 text-body-sm text-on-surface">
                <p>
                  O robô de {machine.name} para na hora{machine.busy ? ', mesmo no meio do cadastro que está fazendo' : ''}. Os outros
                  computadores não mudam. Para usar este de novo, será preciso instalar outra vez.
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void run(() => revokeRobotMachine(userId, machine.id))}
                    className="rounded-lg bg-error px-3 py-2 text-label-md font-semibold text-on-error disabled:opacity-60"
                  >
                    Cancelar acesso
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevoking(null)}
                    className="rounded-lg border border-outline px-3 py-2 text-label-md font-semibold text-on-surface-variant"
                  >
                    Voltar
                  </button>
                </div>
              </div>
            )}
            {confirming === machine.id && (
              <div className="mt-3 border-t border-outline-variant pt-3 text-body-sm text-on-surface">
                <p>
                  {active?.name} vai {active?.busy ? 'terminar o cadastro atual e ' : ''}fechar a sessão da Caixa
                  {active?.operator ? ` de ${active.operator}` : ''}. Depois é só entrar aqui.
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => choose(machine)}
                    className="rounded-lg bg-primary px-3 py-2 text-label-md font-semibold text-on-primary disabled:opacity-60"
                  >
                    Trocar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(null)}
                    className="rounded-lg border border-outline px-3 py-2 text-label-md font-semibold text-on-surface-variant"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {hasOutdatedMachine(machines) && (
        <p className="mt-2 text-body-sm text-on-surface-variant">
          Os computadores estão com versões diferentes do robô (
          {machines.filter((item) => item.online).map((item) => `${item.name}: ${machineVersion(item) ?? 'antiga'}`).join(', ')}
          ). Cada um se atualiza sozinho quando está sem login.
        </p>
      )}
      {error && <p className="mt-2 text-body-sm font-semibold text-error">{error}</p>}
    </div>
  )
}
