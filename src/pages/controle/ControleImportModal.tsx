import { useState } from 'react'
import { toast } from 'sonner'
import { type ControlImportResult, type ControlKind, importControl } from './controleApi'
import { monthLabel } from './controleUtils'

type Props = {
  userId: string
  months: string[]
  initialMonth: string
  onClose: () => void
  onImported: (kind: ControlKind, month: string) => void
}

export function ControleImportModal({ userId, months, initialMonth, onClose, onImported }: Props) {
  const [text, setText] = useState('')
  const [month, setMonth] = useState(initialMonth)
  const [preview, setPreview] = useState<ControlImportResult | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  async function send(confirm: boolean) {
    setIsBusy(true)
    try {
      const result = await importControl(userId, text, month, confirm)
      if (confirm) {
        toast.success(`${result.total} clientes importados.`)
        onImported(result.kind, month)
      } else {
        setPreview(result)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível ler a planilha.')
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Importar planilha">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-surface-container-lowest p-6 shadow-xl">
        <h2 className="text-headline-sm font-semibold text-on-surface">Importar planilha</h2>
        <p className="mt-2 text-body-md text-on-surface-variant">
          Abra a planilha no Google, clique numa célula, aperte Ctrl+A e Ctrl+C, e cole aqui com Ctrl+V. O sistema
          reconhece se é a de clientes ou a de usados. O que já foi digitado no sistema não é trocado.
        </p>

        <label className="mt-4 flex flex-col gap-2 text-label-md font-semibold text-on-surface">
          Mês (só para a planilha de clientes)
          <select
            className="rounded-xl border border-outline-variant bg-transparent px-3 py-2 font-normal"
            value={month}
            onChange={(event) => {
              setMonth(event.target.value)
              setPreview(null)
            }}
          >
            {months.map((item) => (
              <option key={item} value={item}>
                {monthLabel(item)}
              </option>
            ))}
          </select>
        </label>

        <label className="mt-4 flex flex-col gap-2 text-label-md font-semibold text-on-surface">
          Planilha copiada
          <textarea
            className="h-40 rounded-xl border border-outline-variant bg-transparent p-3 font-mono text-body-sm font-normal"
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              setPreview(null)
            }}
          />
        </label>

        {preview ? (
          <div className="mt-4 rounded-xl bg-surface-container-low p-4 text-body-md text-on-surface">
            <p className="font-semibold">
              {preview.kind === 'used' ? 'Controle de usados' : `Controle de clientes, ${monthLabel(month)}`}:{' '}
              {preview.total} clientes
            </p>
            <p>{preview.matched} têm proposta no sistema e serão ligados a ela pelo CPF.</p>
            {preview.withoutProposal.length > 0 ? (
              <p>
                {preview.withoutProposal.length} sem proposta entram só com os dados da planilha:{' '}
                {preview.withoutProposal.join(', ')}.
              </p>
            ) : null}
            {preview.ignored > 0 ? <p>{preview.ignored} linhas sem nome ou CPF válido ficam de fora.</p> : null}
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-outline-variant px-4 py-2.5 text-label-md font-semibold text-on-surface"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={isBusy || !text.trim()}
            onClick={() => void send(preview !== null)}
            className="rounded-xl bg-primary px-4 py-2.5 text-label-md font-semibold text-on-primary disabled:opacity-50"
          >
            {isBusy ? 'Aguarde...' : preview ? 'Confirmar importação' : 'Conferir antes de importar'}
          </button>
        </div>
      </div>
    </div>
  )
}
