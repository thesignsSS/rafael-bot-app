/**
 * Converte o comprovante HTML de uma certidão em PDF no navegador.
 *
 * Alguns órgãos só entregam o comprovante em HTML (via Infosimples). O HTML
 * vem de sites de terceiros, por isso é renderizado num iframe sandbox sem
 * scripts antes de virar imagem e PDF A4 (jsPDF). A imagem é feita com
 * html-to-image (SVG foreignObject), que usa o próprio motor de layout do
 * navegador: o resultado fica igual ao que a página mostra (o html2canvas
 * redesenhava o texto e juntava palavras em textos justificados). Por cima da
 * imagem vai uma camada de texto invisível, palavra por palavra, na mesma
 * posição (como um PDF com OCR), para o texto ser selecionável e pesquisável.
 * As bibliotecas são carregadas sob demanda para não pesar no bundle inicial.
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
      height: '100px',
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
    // Muitos comprovantes de órgãos públicos não têm <!DOCTYPE> e abririam em
    // "quirks mode"; o SVG foreignObject da imagem é sempre modo padrão.
    frame.srcdoc = /^\s*<!doctype/i.test(html) ? html : `<!DOCTYPE html>${html}`
    document.body.appendChild(frame)
  })
}

type WordBox = { text: string; left: number; top: number; width: number; height: number }

/** Posição (em px CSS, relativa ao topo do documento) de cada palavra visível. */
function collectWords(doc: Document): WordBox[] {
  const origin = doc.documentElement.getBoundingClientRect()
  const view = doc.defaultView
  const walker = doc.createTreeWalker(doc.documentElement, NodeFilter.SHOW_TEXT)
  const range = doc.createRange()
  const words: WordBox[] = []

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const content = node.textContent ?? ''
    const parent = node.parentElement
    if (!content.trim() || !parent) continue
    if (parent.closest('style, script, title')) continue
    const style = view?.getComputedStyle(parent)
    if (style && (style.visibility === 'hidden' || style.display === 'none')) continue

    for (const match of content.matchAll(/\S+/g)) {
      range.setStart(node, match.index)
      range.setEnd(node, match.index + match[0].length)
      const rect = range.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1) continue
      words.push({
        text: match[0],
        left: rect.left - origin.left,
        top: rect.top - origin.top,
        width: rect.width,
        height: rect.height,
      })
    }
  }
  return words
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Não foi possível desenhar a certidão.'))
    image.src = url
  })
}

export async function htmlToPdf(blob: Blob): Promise<Blob> {
  const html = await blob.text()
  const [{ toSvg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')])

  // 1. Abre o HTML original e gera um SVG (foreignObject) com a página.
  const source = await renderInIframe(html)
  let svgUrl: string
  let width: number
  let height: number
  try {
    const doc = source.contentDocument
    if (!doc?.body) throw new Error('Não foi possível ler a certidão.')
    const root = doc.documentElement
    // Fundo branco em toda a página, inclusive se o HTML não definir cor de fundo.
    if (!root.style.backgroundColor) root.style.backgroundColor = '#ffffff'
    width = RENDER_WIDTH_PX
    height = Math.max(root.scrollHeight, doc.body.scrollHeight)
    svgUrl = await toSvg(root, {
      width,
      height,
      backgroundColor: '#ffffff',
      // Imagens de outros sites sem CORS viram um pixel transparente em vez de quebrar.
      imagePlaceholder:
        'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
      cacheBust: false,
    })
  } finally {
    source.remove()
  }

  // 2. Mede as palavras no PRÓPRIO SVG que vira imagem. Medir no HTML original
  //    desalinhava a seleção: a cópia do html-to-image nem sempre tem o mesmo
  //    layout (alturas de linha, imagens, fontes), e a diferença se acumulava.
  //    O SVG vai embutido (via DOM) numa página HTML vazia, sem margens, na
  //    mesma posição (0, 0) em que é desenhado no canvas.
  const svgText = decodeURIComponent(svgUrl.slice(svgUrl.indexOf(',') + 1))
  const svgDocument = new DOMParser().parseFromString(svgText, 'image/svg+xml')
  if (svgDocument.querySelector('parsererror')) throw new Error('Não foi possível ler a certidão.')
  let words: WordBox[]
  const measured = await renderInIframe(
    '<!DOCTYPE html><html><head></head><body style="margin:0"></body></html>',
  )
  try {
    const measureDoc = measured.contentDocument
    if (!measureDoc?.body) throw new Error('Não foi possível ler a certidão.')
    const svgElement = measureDoc.importNode(svgDocument.documentElement, true) as unknown as SVGSVGElement
    svgElement.style.display = 'block'
    measureDoc.body.appendChild(svgElement)
    words = collectWords(measureDoc)
  } finally {
    measured.remove()
  }

  // 3. Desenha o mesmo SVG num canvas (2x para ficar nítido).
  const image = await loadImage(svgUrl)
  const maxCanvasSide = 16000
  const scale = Math.min(2, maxCanvasSide / height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Não foi possível gerar o PDF.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)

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

  // Camada de texto invisível (renderingMode "invisible"): não aparece, mas
  // permite selecionar, copiar e buscar. As fontes padrão do PDF cobrem os
  // acentos do português (WinAnsi).
  const mmPerCssPx = scale / pxPerMm
  const ptPerMm = 72 / 25.4
  pdf.setFont('helvetica', 'normal')
  for (const word of words) {
    const topPx = word.top * scale
    const page = Math.floor(topPx / pageHeightPx)
    if (page >= pdf.getNumberOfPages()) continue
    pdf.setPage(page + 1)
    const heightMm = word.height * mmPerCssPx
    pdf.setFontSize(heightMm * ptPerMm * 0.85)
    const widthMm = word.width * mmPerCssPx
    const naturalWidth = pdf.getTextWidth(word.text)
    // Centralizado na altura da palavra, para a seleção cobrir o texto visível.
    const centerPx = (word.top + word.height / 2) * scale - page * pageHeightPx
    // O espaço no fim separa as palavras ao copiar o texto.
    pdf.text(`${word.text} `, MARGIN_MM + word.left * mmPerCssPx, MARGIN_MM + centerPx / pxPerMm, {
      baseline: 'middle',
      renderingMode: 'invisible',
      horizontalScale: naturalWidth > 0 ? widthMm / naturalWidth : 1,
    })
  }

  return pdf.output('blob')
}
