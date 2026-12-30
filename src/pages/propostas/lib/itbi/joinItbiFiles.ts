import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, type PDFPage } from 'pdf-lib'

const A4 = { short: 595.28, long: 841.89 }
const MARGIN = 24

export type JoinFile = { name: string; bytes: Uint8Array }
export type Photo = { bytes: Uint8Array; width: number; height: number }

const startsWith = (bytes: Uint8Array, signature: number[]) => signature.every((value, index) => bytes[index] === value)

/** O cabeçalho do PDF pode vir depois de alguns bytes soltos. */
const isPdf = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')
const isPhoto = (bytes: Uint8Array) => startsWith(bytes, [0xff, 0xd8, 0xff]) || startsWith(bytes, [0x89, 0x50, 0x4e, 0x47])

function isSigned(bytes: Uint8Array): boolean {
  return new TextDecoder('latin1').decode(bytes).includes('/ByteRange')
}

/**
 * Junta tudo em um PDF, na ordem recebida: PDF entra página por página e foto
 * vira uma folha A4. Um arquivo que não abre para tudo, com o nome dele no
 * erro: a prefeitura não pode receber a pasta faltando documento.
 */
export async function joinItbiFiles(
  files: JoinFile[],
  toJpeg: (bytes: Uint8Array) => Promise<Photo> = photoToJpeg,
): Promise<{ bytes: Uint8Array; pages: number; signed: string[] }> {
  const output = await PDFDocument.create()
  const signed: string[] = []

  for (const file of files) {
    if (isPdf(file.bytes)) {
      const source = await openPdf(file)
      if (isSigned(file.bytes)) signed.push(file.name)
      source.getPages().forEach(printFields)
      for (const page of await output.copyPages(source, source.getPageIndices())) output.addPage(page)
    } else if (isPhoto(file.bytes)) {
      const photo = await toJpeg(file.bytes).catch(() => {
        throw new Error(`Não consegui abrir a foto "${file.name}". Anexe de novo e tente outra vez.`)
      })
      const image = await output.embedJpg(photo.bytes)
      const landscape = photo.width > photo.height
      const page = output.addPage(landscape ? [A4.long, A4.short] : [A4.short, A4.long])
      const scale = Math.min((page.getWidth() - MARGIN * 2) / photo.width, (page.getHeight() - MARGIN * 2) / photo.height)
      const width = photo.width * scale
      const height = photo.height * scale
      page.drawImage(image, { x: (page.getWidth() - width) / 2, y: (page.getHeight() - height) / 2, width, height })
    } else {
      throw new Error(`"${file.name}" não é PDF nem foto. Troque por um PDF, JPG ou PNG.`)
    }
  }

  return { bytes: await output.save(), pages: output.getPageCount(), signed }
}

async function openPdf(file: JoinFile): Promise<PDFDocument> {
  try {
    const source = await PDFDocument.load(file.bytes, { updateMetadata: false })
    if (source.getPageCount()) return source
  } catch (error) {
    if (/encrypt/i.test(error instanceof Error ? error.message : '')) {
      throw new Error(`"${file.name}" está protegido com senha. Troque por uma cópia sem senha.`)
    }
  }
  throw new Error(`Não consegui abrir "${file.name}". O arquivo pode estar com defeito: anexe de novo.`)
}

/**
 * Campos preenchidos e o quadro da assinatura digital ficam "por cima" da
 * página e somem ao juntar. Aqui eles são impressos na própria página.
 */
function printFields(page: PDFPage): void {
  const { context } = page.doc
  const annotations = page.node.Annots()
  if (!annotations) return
  const kept: PDFRef[] = []
  const drawn: string[] = []

  for (let index = 0; index < annotations.size(); index++) {
    const reference = annotations.get(index)
    const annotation = context.lookup(reference)
    if (!(annotation instanceof PDFDict) || annotation.lookup(PDFName.of('Subtype'))?.toString() !== '/Widget') {
      if (reference instanceof PDFRef) kept.push(reference)
      continue
    }
    const flags = annotation.lookup(PDFName.of('F'))
    // 2 = escondido, 32 = não mostrar.
    if (flags instanceof PDFNumber && flags.asNumber() & (2 | 32)) continue

    const look = appearanceOf(annotation)
    const rect = annotation.lookup(PDFName.of('Rect'))
    const stream = look && context.lookup(look)
    if (!look || !(stream instanceof PDFRawStream || (stream && 'dict' in stream)) || !(rect instanceof PDFArray)) continue
    const dict = (stream as PDFRawStream).dict
    const box = numbers(dict.lookup(PDFName.of('BBox')))
    const [x1, y1, x2, y2] = numbers(rect)
    if (box.length !== 4 || y2 === undefined) continue

    const matrix = numbers(dict.lookup(PDFName.of('Matrix')))
    const [a, b, c, d, e, f] = matrix.length === 6 ? matrix : [1, 0, 0, 1, 0, 0]
    const corners = [[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].map(([x, y]) => [a * x + c * y + e, b * x + d * y + f])
    const left = Math.min(...corners.map(([x]) => x))
    const bottom = Math.min(...corners.map(([, y]) => y))
    const width = Math.max(...corners.map(([x]) => x)) - left
    const height = Math.max(...corners.map(([, y]) => y)) - bottom
    if (!width || !height) continue
    const scaleX = Math.abs(x2 - x1) / width
    const scaleY = Math.abs(y2 - y1) / height

    dict.set(PDFName.of('Type'), PDFName.of('XObject'))
    dict.set(PDFName.of('Subtype'), PDFName.of('Form'))
    const name = page.node.newXObject('Campo', look)
    const place = [scaleX, 0, 0, scaleY, Math.min(x1, x2) - left * scaleX, Math.min(y1, y2) - bottom * scaleY]
    drawn.push(`q ${place.map((value) => value.toFixed(5)).join(' ')} cm ${name} Do Q`)
  }

  page.node.set(PDFName.of('Annots'), context.obj(kept))
  if (!drawn.length) return
  // O conteúdo antigo entre "q" e "Q": o que ele mudou não vale para os campos.
  page.node.normalize()
  page.node.wrapContentStreams(
    context.register(context.stream('q\n')),
    context.register(context.stream(`\nQ\n${drawn.join('\n')}\n`)),
  )
}

function appearanceOf(annotation: PDFDict): PDFRef | null {
  const appearances = annotation.lookup(PDFName.of('AP'))
  if (!(appearances instanceof PDFDict)) return null
  const normal = appearances.get(PDFName.of('N'))
  const value = appearances.lookup(PDFName.of('N'))
  if (value instanceof PDFDict) {
    // Caixinha: uma aparência para marcada e outra para vazia.
    const state = annotation.lookup(PDFName.of('AS'))
    const chosen = state instanceof PDFName ? value.get(state) : undefined
    return chosen instanceof PDFRef ? chosen : null
  }
  return normal instanceof PDFRef ? normal : null
}

const numbers = (value: unknown): number[] =>
  value instanceof PDFArray ? value.asArray().flatMap((item) => (item instanceof PDFNumber ? [item.asNumber()] : [])) : []

/** Foto em pé e com letra legível, sem deixar o arquivo enorme. */
async function photoToJpeg(bytes: Uint8Array): Promise<Photo> {
  const { fitPhoto } = await import('../../../../lib/lightPhotos')
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]), { imageOrientation: 'from-image' })
  try {
    const canvas = document.createElement('canvas')
    Object.assign(canvas, fitPhoto(bitmap.width, bitmap.height))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('canvas')
    // PNG com fundo transparente ficaria preto no JPG.
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob) throw new Error('jpeg')
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height }
  } finally {
    bitmap.close()
  }
}
