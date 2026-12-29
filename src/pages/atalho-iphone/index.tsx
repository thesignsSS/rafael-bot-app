import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { fetchShortcutKey, IPHONE_SHORTCUT_URL } from '../../lib/iphoneShortcut'

const button = 'block w-full rounded-xl px-4 py-3.5 text-center text-label-md font-semibold disabled:opacity-50'
const card = 'flex flex-col gap-3 rounded-2xl border border-outline-variant bg-surface-container-lowest p-4'

/** Instalação do atalho que põe "Enviar para Effectus" no Compartilhar do iPhone. */
export default function AtalhoIphonePage() {
  const [key, setKey] = useState('')
  const [error, setError] = useState('')

  useDocumentTitle('Atalho do iPhone | Effectus')

  useEffect(() => {
    fetchShortcutKey().then(setKey, (failure: unknown) =>
      setError(failure instanceof Error ? failure.message : 'Não foi possível buscar a sua chave.'),
    )
  }, [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(key)
      toast.success('Chave copiada.')
    } catch {
      toast.error('Não consegui copiar. Toque e segure na chave para copiar.')
    }
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5 pb-24">
      <div>
        <h1 className="text-headline-lg font-bold text-on-surface">Atalho do iPhone</h1>
        <p className="mt-2 text-body-md text-on-surface-variant">
          Instale uma vez. Depois, no WhatsApp, é tocar em <strong>Compartilhar → Enviar para Effectus</strong>.
        </p>
      </div>

      <section className={card}>
        <h2 className="text-headline-md font-semibold text-on-surface">1. Copie a sua chave</h2>
        <p className="text-body-sm text-on-surface-variant">
          Ela é só sua: os documentos chegam na sua conta. Não passe para outro corretor.
        </p>
        {error ? (
          <p className="text-body-md text-error">{error}</p>
        ) : (
          <p className="select-all break-all rounded-xl bg-surface-container-low p-3 text-body-sm text-on-surface">
            {key || 'Buscando...'}
          </p>
        )}
        <button type="button" className={`${button} bg-primary text-on-primary`} disabled={!key} onClick={() => void copy()}>
          Copiar chave
        </button>
      </section>

      <section className={card}>
        <h2 className="text-headline-md font-semibold text-on-surface">2. Instale o atalho</h2>
        {IPHONE_SHORTCUT_URL ? (
          <>
            <a className={`${button} bg-primary text-on-primary`} href={IPHONE_SHORTCUT_URL}>
              Instalar o atalho
            </a>
            <p className="text-body-md text-on-surface-variant">
              Toque em <strong>Configurar Atalho</strong>, cole a chave e depois em <strong>Adicionar Atalho</strong>.
            </p>
          </>
        ) : (
          <p className="text-body-md text-on-surface-variant">O atalho ainda está em teste.</p>
        )}
      </section>

      <section className={card}>
        <h2 className="text-headline-md font-semibold text-on-surface">3. Use no WhatsApp</h2>
        <p className="text-body-md text-on-surface-variant">
          Selecione os documentos, toque em compartilhar e em <strong>Enviar para Effectus</strong>. Na primeira vez, o
          iPhone pergunta se pode enviar: toque em <strong>Permitir Sempre</strong>.
        </p>
      </section>
    </div>
  )
}
