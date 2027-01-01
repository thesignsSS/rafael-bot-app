import { useId, useState } from 'react'

type Props = {
  question: string
  initialNote?: string
  confirmLabel: string
  busy: boolean
  onConfirm: (note: string) => void
  onCancel: () => void
}

/** Recado opcional antes de fechar uma ou várias falhas, na própria tela. */
export function FalhaNota({ question, initialNote = '', confirmLabel, busy, onConfirm, onCancel }: Props) {
  const id = useId()
  const [note, setNote] = useState(initialNote)

  return (
    <form
      className="w-full space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        onConfirm(note)
      }}
    >
      <label htmlFor={id} className="block text-label-md font-semibold text-on-surface">
        {question} <span className="font-normal text-on-surface-variant">(opcional)</span>
      </label>
      <textarea
        id={id}
        autoFocus
        rows={2}
        value={note}
        disabled={busy}
        onChange={(event) => setNote(event.target.value)}
        className="w-full rounded-xl border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:outline-none"
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-primary px-4 py-2 text-label-md font-semibold text-on-primary transition-all hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Salvando…' : confirmLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="rounded-xl border border-outline-variant px-3 py-2 text-label-md font-semibold text-on-surface transition-colors hover:bg-surface-container-low disabled:cursor-not-allowed disabled:opacity-50"
        >
          Voltar
        </button>
      </div>
    </form>
  )
}
