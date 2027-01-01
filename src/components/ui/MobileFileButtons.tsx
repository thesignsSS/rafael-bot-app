import type { ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { isAndroid, isInstalled, useInstallPrompt } from '../../lib/device'
import { IPHONE_SHORTCUT_URL } from '../../lib/iphoneShortcut'
import { Icon } from './Icon'

// JPG e PNG (e não "qualquer imagem"): assim o iPhone converte a foto antes de entregar.
const PHOTO = 'image/jpeg,image/png'

type MobileFileButtonsProps = {
  /** Extensões aceitas em "Arquivos", sem as de foto: com elas o Android abre a câmera junto. */
  documentTypes?: string
  disabled?: boolean
  onFiles: (files: File[]) => void
}

/** Anexar pelo celular. No computador não aparece: lá continua a área de arrastar e soltar. */
export function MobileFileButtons({ documentTypes = '.pdf', disabled = false, onFiles }: MobileFileButtonsProps) {
  const install = useInstallPrompt()

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? [])
    if (files.length > 0) onFiles(files)
    event.target.value = ''
  }

  const options = [
    { label: 'Tirar foto', icon: 'photo_camera', accept: PHOTO, capture: true },
    { label: 'Galeria', icon: 'photo_library', accept: PHOTO, capture: false },
    { label: 'Arquivos', icon: 'folder_open', accept: documentTypes, capture: false },
  ]

  return (
    <div className="hidden pointer-coarse:block">
      <div className="grid grid-cols-3 gap-2">
        {options.map((option) => (
          <label
            key={option.label}
            className={`flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border border-primary/30 bg-surface-container-low px-2 py-3 text-center text-label-md font-semibold text-on-surface active:bg-primary/10 ${
              disabled ? 'opacity-50' : 'cursor-pointer'
            }`}
          >
            <Icon name={option.icon} size={30} className="text-primary" />
            {option.label}
            <input
              type="file"
              accept={option.accept}
              capture={option.capture ? 'environment' : undefined}
              multiple={!option.capture}
              disabled={disabled}
              className="sr-only"
              onChange={pick}
            />
          </label>
        ))}
      </div>

      <div className="mt-3 rounded-xl bg-surface-container-low px-4 py-3 text-left text-body-sm text-on-surface-variant">
        <p className="font-semibold text-on-surface">O documento chegou pelo WhatsApp?</p>
        {!isAndroid() && IPHONE_SHORTCUT_URL ? (
          <p className="mt-1">
            No WhatsApp, selecione os documentos e toque em <strong>Compartilhar → Enviar para Effectus</strong>. Ainda não
            tem?{' '}
            <Link className="font-semibold text-primary underline" to="/atalho-iphone">
              Instale o atalho
            </Link>
            , é uma vez só.
          </p>
        ) : !isAndroid() ? (
          <p className="mt-1">
            No WhatsApp, abra o documento, toque em compartilhar e em <strong>Salvar em Arquivos</strong>. Depois volte
            aqui e toque em <strong>Arquivos</strong>. Foto: salve na galeria e toque em <strong>Galeria</strong>.
          </p>
        ) : isInstalled() ? (
          <p className="mt-1">
            No WhatsApp, selecione os documentos e toque em <strong>Compartilhar → Effectus</strong>. Eles chegam aqui
            sem precisar procurar.
          </p>
        ) : (
          <>
            <p className="mt-1">
              Instale o Effectus no celular, uma vez só. Depois é selecionar os documentos no WhatsApp e tocar em{' '}
              <strong>Compartilhar → Effectus</strong>.
            </p>
            {install ? (
              <button
                type="button"
                onClick={install}
                className="mt-3 w-full rounded-xl bg-primary px-4 py-3 text-label-md font-semibold text-on-primary"
              >
                Instalar o Effectus
              </button>
            ) : (
              <p className="mt-1">
                Para instalar: no menu <strong>⋮</strong> do Chrome, toque em <strong>Adicionar à tela inicial</strong>.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  )
}
