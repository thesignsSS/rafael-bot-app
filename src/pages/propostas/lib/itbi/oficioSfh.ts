import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import type { ItbiForm } from './itbiTypes'

/**
 * Ofício de Pacajus: declaração de que o financiamento vem do SFH, que a agência
 * assina pelo gov.br e vai junto com o requerimento de ITBI. Mesmo conteúdo da
 * planilha que o escritório usava, gerado direto em PDF (o gov.br assina PDF).
 *
 * ITBI de Pacajus: 0,5% sobre o valor financiado pela CAIXA e 2% sobre a
 * diferença entre a venda e o financiamento.
 */

export const OFICIO_MUNICIPIOS = ['PACAJUS']

export const ITBI_RATE_FINANCIADO = 0.005
export const ITBI_RATE_NAO_FINANCIADO = 0.02

const DECLARATION =
  'Declaramos, sob as penas da lei, que as informações prestadas são verdadeiras e que os recursos relativos ao ' +
  'contrato de financiamento vêm do Sistema Financeiro da Habitação (SFH), regendo-se pela lei nº 4.380, de 21 de ' +
  'agosto de 1964, sem qualquer vinculação ou associação a outra fonte de financiamento.'

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .trim()

export function needsOficioSfh(form: Pick<ItbiForm, 'imovel'>) {
  return OFICIO_MUNICIPIOS.includes(plain(form.imovel.cidade))
}

/**
 * "139.195,55" → 139195.55 (vazio → null). Centavos com ponto também valem:
 * "200000.00" é duzentos mil, não vinte milhões ("200.000" continua sendo duzentos mil).
 */
export function parseBrMoney(value: string): number | null {
  const cleaned = value.replace(/[^\d.,-]/g, '')
  if (!cleaned) return null
  // Ponto com 1 ou 2 números no fim é separador de centavos; milhar tem sempre 3.
  const normalized = /\.\d{1,2}$/.test(cleaned)
    ? cleaned.replace(/[.,](?=.*\.)/g, '')
    : cleaned.replace(/\./g, '').replace(',', '.')
  const number = Number(normalized)
  return Number.isFinite(number) ? number : null
}

export function formatBrMoney(value: number) {
  return `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export type OficioItbi = {
  financiado: number
  naoFinanciado: number
  itbiFinanciado: number
  itbiNaoFinanciado: number
  total: number
}

/** Cálculo do ITBI do ofício; null quando falta o valor de compra e venda. */
export function computeOficioItbi(form: Pick<ItbiForm, 'valores'>): OficioItbi | null {
  const compra = parseBrMoney(form.valores.compraVenda)
  if (compra === null) return null
  const financiado = Math.min(parseBrMoney(form.valores.financiado) ?? 0, compra)
  const naoFinanciado = Math.max(compra - financiado, 0)
  const round = (value: number) => Math.round(value * 100) / 100
  const itbiFinanciado = round(financiado * ITBI_RATE_FINANCIADO)
  const itbiNaoFinanciado = round(naoFinanciado * ITBI_RATE_NAO_FINANCIADO)
  return { financiado, naoFinanciado, itbiFinanciado, itbiNaoFinanciado, total: round(itbiFinanciado + itbiNaoFinanciado) }
}

const join = (parts: Array<string | undefined>, separator: string) =>
  parts.map((part) => (part ?? '').trim()).filter(Boolean).join(separator)

/** "RUA DO CONSOLO, nº 22, AP 1, PAJEU, PACAJUS - CE" */
export function oficioPropertyAddress(form: Pick<ItbiForm, 'imovel'>) {
  const { imovel } = form
  return join(
    [
      imovel.logradouro,
      imovel.numero && `nº ${imovel.numero}`,
      imovel.complemento,
      imovel.condominio && `COND. ${imovel.condominio}`,
      imovel.bairro,
      join([imovel.cidade, imovel.uf], ' - '),
    ],
    ', ',
  )
}

const area = (value: string) => (value.trim() ? `${value.trim()} m²` : '')

function dateLine(form: Pick<ItbiForm, 'dataRequerimento'>) {
  const match = form.dataRequerimento.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!match) return 'Fortaleza - CE, ____ de ______________ de ______.'
  return `Fortaleza - CE, ${match[1]} de ${MONTHS[Number(match[2]) - 1] ?? ''} de ${match[3]}.`
}

/** Troca o que a fonte padrão do PDF não escreve. */
export function encodable(font: PDFFont, text: string) {
  return [...text.replace(/\s+/g, ' ').trim()]
    .map((char) => {
      try {
        font.encodeText(char)
        return char
      } catch {
        const stripped = char.normalize('NFD').replace(/[̀-ͯ]/g, '')
        try {
          font.encodeText(stripped)
          return stripped
        } catch {
          return ''
        }
      }
    })
    .join('')
}

export function wrap(font: PDFFont, text: string, size: number, width: number) {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (line && font.widthOfTextAtSize(next, size) > width) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

/** Gera o ofício em PDF (A4) com os dados conferidos na tela do ITBI. */
export async function buildOficioSfhPdf(form: ItbiForm) {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([595.28, 841.89])
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const black = rgb(0, 0, 0)
  const left = 60
  const right = 535
  const width = right - left
  let y = 770

  const text = (p: PDFPage, value: string, x: number, at: number, opts: { font?: PDFFont; size?: number; maxWidth?: number } = {}) => {
    const font = opts.font ?? regular
    const content = encodable(font, value)
    if (!content) return
    let size = opts.size ?? 10
    if (opts.maxWidth) {
      while (size > 6 && font.widthOfTextAtSize(content, size) > opts.maxWidth) size -= 0.5
    }
    p.drawText(content, { x, y: at, size, font, color: black })
  }
  const labelValue = (label: string, value: string, at: number, x = left, valueX = left + 150, maxWidth = right - (left + 150)) => {
    text(page, label, x, at, { font: bold })
    text(page, value, valueX, at, { maxWidth })
  }
  const line = (at: number, x1 = left, x2 = right, thickness = 0.6) =>
    page.drawLine({ start: { x: x1, y: at }, end: { x: x2, y: at }, thickness, color: black })

  text(page, 'DECLARAÇÃO PARA FINS DE ITBI — PREFEITURA DE PACAJUS', left, y, { font: bold, size: 12, maxWidth: width })
  y -= 40

  const vendedores = form.transmitentes.filter((party) => party.nome.trim())
  const compradores = form.adquirentes.filter((party) => party.nome.trim())
  labelValue('VENDEDOR:', join(vendedores.map((party) => party.nome), ' E '), y, left, left + 80, 230)
  labelValue('CNPJ/CPF:', join(vendedores.map((party) => party.cpfCnpj), ' / '), y, 375, 435, right - 435)
  y -= 30
  labelValue('COMPRADOR:', join(compradores.map((party) => party.nome), ' E '), y, left, left + 80, 230)
  labelValue('CPF:', join(compradores.map((party) => party.cpfCnpj), ' / '), y, 375, 435, right - 435)
  y -= 40

  for (const row of wrap(bold, encodable(bold, DECLARATION), 10, width)) {
    text(page, row, left, y, { font: bold })
    y -= 14
  }
  y -= 22

  const itbi = computeOficioItbi(form)
  const compra = parseBrMoney(form.valores.compraVenda)
  const avaliacao = parseBrMoney(form.valores.avaliacao ?? '')

  labelValue('Endereço do Imóvel:', oficioPropertyAddress(form), y)
  y -= 20
  labelValue('Matrícula:', form.imovel.matricula, y)
  y -= 20
  labelValue('Área Privativa:', area(form.imovel.areaPrivativa), y)
  y -= 20
  labelValue('Área Total:', area(form.imovel.areaTotal), y)
  y -= 20
  labelValue('Valor de Compra e Venda do imóvel:', compra === null ? '' : formatBrMoney(compra), y, left, left + 210)
  y -= 20
  labelValue('Valor de avaliação do imóvel:', avaliacao === null ? '' : formatBrMoney(avaliacao), y, left, left + 210)
  y -= 36

  // Tabela do ITBI.
  const cols = [left, left + 160, left + 290, left + 360, right]
  const rowHeight = 20
  const rows: Array<[string, string, string, string]> = [
    ['', 'VALORES', '%', 'ITBI'],
    [
      'Valor Financiado',
      itbi ? formatBrMoney(itbi.financiado) : '',
      '0,50%',
      itbi ? formatBrMoney(itbi.itbiFinanciado) : '',
    ],
    [
      'Valor Não Financiado',
      itbi ? formatBrMoney(itbi.naoFinanciado) : '',
      '2,00%',
      itbi ? formatBrMoney(itbi.itbiNaoFinanciado) : '',
    ],
    ['', '', 'TOTAL ITBI', itbi ? formatBrMoney(itbi.total) : ''],
  ]
  const top = y + 14
  rows.forEach((row, index) => {
    const at = top - (index + 1) * rowHeight + 6
    row.forEach((cell, column) => {
      const isHeader = index === 0 || (index === rows.length - 1 && column >= 2)
      text(page, cell, cols[column] + 6, at, { font: isHeader ? bold : regular, maxWidth: cols[column + 1] - cols[column] - 12 })
    })
  })
  for (let index = 0; index <= rows.length; index += 1) line(top - index * rowHeight)
  for (const x of cols) {
    page.drawLine({ start: { x, y: top }, end: { x, y: top - rows.length * rowHeight }, thickness: 0.6, color: black })
  }
  y = top - rows.length * rowHeight - 60

  text(page, dateLine(form), left, y)
  y -= 70
  line(y, 300, right)
  text(page, 'CAIXA', 300, y - 14, { font: bold })
  text(page, '(assinatura da agência pelo gov.br)', 300, y - 28, { size: 8 })

  y = 110
  text(page, 'ATENÇÃO! Levar Certidão Negativa Municipal para o Cartório.', left, y, { font: bold, size: 9 })
  y -= 16
  for (const row of wrap(
    regular,
    'Obs: ITBI = 0,5% sobre o valor do financiamento efetuado pela CAIXA e 2% sobre o valor da diferença entre a venda e o financiamento.',
    9,
    width,
  )) {
    text(page, row, left, y, { size: 9 })
    y -= 12
  }

  pdf.setTitle('Declaração SFH para ITBI — Pacajus')
  pdf.setProducer('Effectus')
  return pdf.save()
}
