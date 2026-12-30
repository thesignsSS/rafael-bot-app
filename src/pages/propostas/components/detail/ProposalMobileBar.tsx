import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../../../../components/ui/Icon'

type ProposalMobileBarProps = {
  isBusy: boolean
  /** Quantos documentos esperam o reenvio da pendência. */
  readyDocuments: number
  /** Só existe quando o corretor já tem algo para reenviar. */
  onResend?: () => void
  onSendDocument: () => void
  onComment: () => void
}

const button =
  'flex min-h-12 flex-auto items-center justify-center gap-2 rounded-xl px-3 whitespace-nowrap text-label-md font-semibold disabled:opacity-50'

/** Barra fixa da proposta no celular: enviar documento e comentar sem precisar rolar a tela. */
export function ProposalMobileBar({ isBusy, readyDocuments, onResend, onSendDocument, onComment }: ProposalMobileBarProps) {
  const barRef = useRef<HTMLDivElement | null>(null)

  // Os botões de chat ficam logo acima da barra (ver .botao-flutuante no index.css).
  useEffect(() => {
    const bar = barRef.current
    if (!bar) return
    const root = document.documentElement
    const observer = new ResizeObserver(() => {
      // Escondida enquanto a pessoa digita, a altura vira 0: mantém a última.
      if (bar.offsetHeight > 0) root.style.setProperty('--barra-celular', `${bar.offsetHeight}px`)
    })
    observer.observe(bar)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--barra-celular')
    }
  }, [])

  return (
    <>
      {/* Espaço para a barra não cobrir o fim da página. */}
      <div aria-hidden className="h-40" />
      {createPortal(
        <div
          ref={barRef}
          role="toolbar"
          aria-label="Ações da proposta"
          className="some-ao-digitar fixed inset-x-0 bottom-0 z-30 flex flex-col gap-2 border-t border-outline-variant bg-surface-container-lowest px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0px_-8px_24px_rgba(15,23,42,0.08)]"
        >
          {onResend ? (
            <button type="button" className={`${button} bg-primary text-on-primary`} disabled={isBusy} onClick={onResend}>
              <Icon name="send" size={20} />
              {isBusy ? 'Enviando...' : 'Reenviar para análise'}
              {!isBusy && readyDocuments > 0
                ? ` (${readyDocuments} ${readyDocuments === 1 ? 'documento' : 'documentos'})`
                : ''}
            </button>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              className={`${button} ${onResend ? 'border border-outline text-primary' : 'bg-primary text-on-primary'}`}
              disabled={isBusy}
              onClick={onSendDocument}
            >
              <Icon name="upload_file" size={20} />
              Enviar documento
            </button>
            <button type="button" className={`${button} border border-outline text-primary`} onClick={onComment}>
              <Icon name="forum" size={20} />
              Comentar
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
