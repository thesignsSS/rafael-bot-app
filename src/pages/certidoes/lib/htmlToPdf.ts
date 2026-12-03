/**
 * Converte o comprovante HTML de uma certidão em PDF no navegador.
 *
 * Alguns órgãos só entregam o comprovante em HTML (via Infosimples). O HTML
 * vem de sites de terceiros, por isso é renderizado num iframe sandbox sem
 * scripts antes de virar imagem (html2canvas) e PDF A4 (jsPDF). As bibliotecas
 * são carregadas sob demanda para não pesar no bundle inicial.
 */
const RENDER_WIDTH_PX = 900
const A4_WIDTH_MM = 210
const A4_HEIGHT_MM = 297
const MARGIN_MM = 8

function renderInIframe(html: string): Promise<HTMLIFrameElement> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-same-origin')
    Object.assign(frame.style, {
      position: 'fixed',
      left: '-10000px',
      top: '0',
      width: `${RENDER_WIDTH_PX}px`,
      height: '1200px',
      border: '0',
      visibility: 'hidden',
    })
    const timer = setTimeout(() => {
      frame.remove()
      reject(new Error('Tempo esgotado ao preparar a certidão.'))
    }, 20000)
    frame.onload = () => {
      clearTimeout(timer)
      resolve(frame)
    }
    frame.srcdoc = html
    document.body.appendChild(frame)
  })
}

export async function htmlToPdf(blob: Blob): Promise<Blob> {
  const html = await blob.text()
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import('html2canvas'),
    import('jspdf'),
  ])

  const frame = await renderInIframe(html)
  try {
    const doc = frame.contentDocument
    if (!doc?.body) throw new Error('Não foi possível ler a certidão.')

    const canvas = await html2canvas(doc.body, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      width: RENDER_WIDTH_PX,
      windowWidth: RENDER_WIDTH_PX,
      windowHeight: doc.documentElement.scrollHeight,
      logging: false,
    })

    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
    const contentWidth = A4_WIDTH_MM - MARGIN_MM * 2
    const contentHeight = A4_HEIGHT_MM - MARGIN_MM * 2
    const pxPerMm = canvas.width / contentWidth
    const pageHeightPx = Math.floor(contentHeight * pxPerMm)

    // Fatia o canvas em páginas A4.
    for (let offset = 0, page = 0; offset < canvas.height; offset += pageHeightPx, page++) {
      const sliceHeight = Math.min(pageHeightPx, canvas.height - offset)
      const slice = document.createElement('canvas')
      slice.width = canvas.width
      slice.height = sliceHeight
      const context = slice.getContext('2d')
      if (!context) throw new Error('Não foi possível gerar o PDF.')
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, slice.width, slice.height)
      context.drawImage(canvas, 0, offset, canvas.width, sliceHeight, 0, 0, canvas.width, sliceHeight)
      if (page > 0) pdf.addPage()
      pdf.addImage(slice.toDataURL('image/jpeg', 0.92), 'JPEG', MARGIN_MM, MARGIN_MM, contentWidth, sliceHeight / pxPerMm)
    }

    return pdf.output('blob')
  } finally {
    frame.remove()
  }
}
