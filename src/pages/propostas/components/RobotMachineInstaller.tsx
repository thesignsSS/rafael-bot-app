import { useState } from 'react'
import { Icon } from '../../../components/ui/Icon'
import { createRobotInstaller } from '../lib/caixaRegistrationApi'
import { installerFileName } from '../lib/robotMachines'

/** "Adicionar computador": baixa o instalador do robô feito para aquele computador. */
export function RobotMachineInstaller({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState<{ name: string; expiresAt: string } | null>(null)

  const create = async () => {
    setSaving(true)
    setError(null)
    setReady(null)
    try {
      const installer = await createRobotInstaller(userId, name)
      const bytes = Uint8Array.from(atob(installer.file), (char) => char.charCodeAt(0))
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }))
      const link = document.createElement('a')
      link.href = url
      link.download = installerFileName(installer.name)
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
      setReady({ name: installer.name, expiresAt: installer.expiresAt })
      setName('')
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Não foi possível criar o instalador.')
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-4 inline-flex items-center gap-1.5 rounded-lg border border-outline px-3 py-2 text-label-md font-semibold text-on-surface-variant transition-colors hover:bg-surface-container"
      >
        <Icon name="add" size={18} />
        Adicionar computador
      </button>
    )
  }

  return (
    <div className="mb-4 rounded-xl border border-outline-variant bg-surface p-3">
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void create()
        }}
      >
        <label htmlFor="robot-machine-name" className="text-label-md font-semibold text-on-surface">
          Nome do computador novo
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            id="robot-machine-name"
            autoFocus
            value={name}
            maxLength={40}
            placeholder="Ex.: PC da recepção"
            onChange={(event) => setName(event.target.value)}
            className="min-w-[180px] flex-1 rounded-lg border border-outline-variant bg-surface px-3 py-2 text-body-md text-on-surface outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={saving || !name.trim()}
            className="rounded-lg bg-primary px-3 py-2 text-label-md font-semibold text-on-primary disabled:opacity-60"
          >
            {saving ? 'Criando…' : 'Baixar instalador'}
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              setReady(null)
              setError(null)
            }}
            className="rounded-lg border border-outline px-3 py-2 text-label-md font-semibold text-on-surface-variant"
          >
            Fechar
          </button>
        </div>
      </form>
      {ready ? (
        <div className="mt-3 text-body-sm text-on-surface" role="status">
          <p className="font-semibold">Instalador de {ready.name} baixado.</p>
          <p className="mt-1">
            Mande o arquivo só para quem vai instalar. Lá, é abrir e clicar em Avançar, Instalar e Concluir. Se o Windows
            avisar que não reconhece o aplicativo: “Mais informações” e “Executar assim mesmo”.
          </p>
          <p className="mt-1 text-on-surface-variant">
            Serve para um computador só e vale até{' '}
            {new Date(ready.expiresAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.
            Baixar outro com o mesmo nome cancela este.
          </p>
        </div>
      ) : (
        <p className="mt-2 text-body-sm text-on-surface-variant">
          O arquivo é feito para esse computador: serve uma vez só, por 24 horas.
        </p>
      )}
      {error && <p className="mt-2 text-body-sm font-semibold text-error">{error}</p>}
    </div>
  )
}
