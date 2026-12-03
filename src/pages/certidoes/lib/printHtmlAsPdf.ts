/**
 * Abre a janela de impressão do navegador para um comprovante em HTML, para o
 * usuário salvar em PDF. O HTML vem de sites de órgãos públicos, então roda num
 * iframe sandbox sem scripts.
 */
export function printHtmlAsPdf(blob: Blob, title: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-same-origin allow-modals')
    frame.style.position = 'fixed'
    frame.style.width = '0'
    frame.style.height = '0'
    frame.style.border = '0'
    frame.style.right = '0'
    frame.style.bottom = '0'

    const cleanup = () => {
      URL.revokeObjectURL(url)
      frame.remove()
    }

    frame.onload = () => {
      const view = frame.contentWindow
      if (!view) {
        cleanup()
        reject(new Error('Não foi possível abrir a certidão para impressão.'))
        return
      }
      // O título vira o nome sugerido do PDF.
      if (frame.contentDocument) frame.contentDocument.title = title
      const previousTitle = document.title
      document.title = title
      view.addEventListener('afterprint', () => {
        document.title = previousTitle
        setTimeout(cleanup, 500)
      })
      view.focus()
      view.print()
      resolve()
    }

    frame.src = url
    document.body.appendChild(frame)
  })
}
