import { PDFCheckBox, PDFDocument, PDFTextField, StandardFonts, rgb, type PDFFont } from 'pdf-lib'
import type { ItbiTemplate } from './itbiTemplates'
import type { ItbiForm } from './itbiTypes'

const DEFAULT_SIZE = 9
const MIN_SIZE = 5

/** Troca o que a fonte padrão do PDF não escreve (ex.: emoji, aspas curvas raras). */
function encodable(font: PDFFont, text: string) {
  return [...text.replace(/\s+/g, ' ').trim()]
    .map((char) => {
      try {
        font.encodeText(char)
        return char
      } catch {
        const plain = char.normalize('NFD').replace(/[̀-ͯ]/g, '')
        try {
          font.encodeText(plain)
          return plain
        } catch {
          return ''
        }
      }
    })
    .join('')
}

/** Tamanho de letra que cabe na largura (diminui até MIN_SIZE). */
function fitSize(font: PDFFont, text: string, width: number, size: number) {
  if (width <= 0) return size
  const at1 = font.widthOfTextAtSize(text, 1)
  return at1 <= 0 ? size : Math.max(MIN_SIZE, Math.min(size, (width - 2) / at1))
}

/**
 * Preenche o modelo com os dados conferidos. Campos do formulário continuam
 * editáveis no leitor de PDF; o texto escrito por cima é definitivo.
 */
export async function fillItbiPdf(templateBytes: ArrayBuffer | Uint8Array, template: ItbiTemplate, form: ItbiForm) {
  const pdf = await PDFDocument.load(templateBytes)
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const pages = pdf.getPages()
  const acroForm = pdf.getForm()
  const missingFields: string[] = []

  for (const slot of template.slots) {
    if ('field' in slot) {
      const text = encodable(font, slot.value(form))
      const field = acroForm.getFieldMaybe(slot.field)

      if (!(field instanceof PDFTextField)) {
        missingFields.push(slot.field)
        continue
      }

      if (!text) continue

      const widget = field.acroField.getWidgets()[0]
      const width = widget ? widget.getRectangle().width : 0
      field.setMaxLength(undefined)
      field.setText(text)
      field.setFontSize(fitSize(font, text, width, DEFAULT_SIZE))
      continue
    }

    if ('check' in slot) {
      const field = acroForm.getFieldMaybe(slot.check)

      if (!(field instanceof PDFCheckBox)) {
        missingFields.push(slot.check)
      } else if (slot.when(form)) {
        field.check()
      }

      continue
    }

    const page = pages[slot.page]
    if (!page) continue

    if ('mark' in slot) {
      if (slot.mark(form)) page.drawText('X', { x: slot.x, y: slot.y, size: 9, font, color: rgb(0, 0, 0) })
      continue
    }

    const text = encodable(font, slot.value(form))
    if (!text) continue

    page.drawText(text, {
      x: slot.x,
      y: slot.y,
      size: fitSize(font, text, slot.w, slot.size ?? DEFAULT_SIZE),
      font,
      color: rgb(0, 0, 0),
    })
  }

  if (acroForm.getFields().length) {
    acroForm.updateFieldAppearances(font)
  }

  pdf.setProducer('Effectus')
  // Sem object streams: alguns modelos (ex.: Barreira) têm a raiz com geração 1, que não pode ir num object stream.
  return { bytes: await pdf.save({ useObjectStreams: false }), missingFields }
}
