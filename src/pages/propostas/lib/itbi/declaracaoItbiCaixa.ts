import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'
import type { ItbiForm, ItbiParty } from './itbiTypes'
import { encodable, parseBrMoney, wrap } from './oficioSfh'

/**
 * Declaração de ITBI da CAIXA (financiamento pelo SFH) que vai junto com o
 * requerimento em Itaitinga, Eusébio, Maracanaú e Caucaia. Mesmo texto do modelo
 * do escritório; a agência assina. Gerada em PDF com os dados conferidos na tela.
 */
export const DECLARACAO_MUNICIPIOS = ['ITAITINGA', 'EUSEBIO', 'MARACANAU', 'CAUCAIA']

const MONTHS = ['JANEIRO', 'FEVEREIRO', 'MARÇO', 'ABRIL', 'MAIO', 'JUNHO', 'JULHO', 'AGOSTO', 'SETEMBRO', 'OUTUBRO', 'NOVEMBRO', 'DEZEMBRO']
const AGENCY = 'CAIXA ECONÔMICA FEDERAL – Agência Papicu (4551)'
const AGENCY_ADDRESS =
  'CAIXA ECONOMICA FEDERAL AG PAPICU - 4551 - R. Des. Lauro Nogueira, 1500 - LOJA 231 - Papicu, Fortaleza - CE, 60175-055 Telefone: (85) 4004-0104'

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .trim()

const join = (parts: Array<string | undefined>, separator: string) =>
  parts.map((part) => (part ?? '').trim()).filter(Boolean).join(separator)

export function needsDeclaracaoCaixa(form: Pick<ItbiForm, 'imovel'>) {
  return DECLARACAO_MUNICIPIOS.includes(plain(form.imovel.cidade))
}

/** "200.000,00" (sem R$, como no modelo); vazio quando não tem o valor. */
export function plainMoney(value: string) {
  const number = parseBrMoney(value)
  return number === null ? '' : number.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

const filled = (parties: ItbiParty[]) => parties.filter((party) => party.nome.trim() || party.cpfCnpj.trim())

const documentLabel = (party: ItbiParty) => (party.cpfCnpj.replace(/\D/g, '').length > 11 ? 'CNPJ' : 'CPF')

/** Quem está pleiteando: "o(a) Sr(a). NOME – CPF x, está" ou "os Srs. A – CPF x e B – CPF y, estão". */
export function buyersSentence(form: Pick<ItbiForm, 'adquirentes'>) {
  const buyers = filled(form.adquirentes).map((party) => join([party.nome, party.cpfCnpj && `CPF ${party.cpfCnpj}`], ' – '))
  if (buyers.length === 0) return 'o(a) Sr(a). ______________________ – CPF ______________, está pleiteando'
  if (buyers.length === 1) return `o(a) Sr(a). ${buyers[0]}, está pleiteando`
  return `os(as) Srs(as). ${buyers.slice(0, -1).join(', ')} e ${buyers[buyers.length - 1]}, estão pleiteando`
}

/** "Programa Minha Casa Minha Vida" ou o produto do espelho. */
export function modalidade(form: Pick<ItbiForm, 'pmcmv' | 'produto'>) {
  if (form.pmcmv) return 'programa Minha Casa Minha Vida'
  return form.produto.trim() || 'Sistema Financeiro da Habitação - SFH'
}

/** "RUA X, 126 - APARTAMENTO 101 - BAIRRO - CIDADE, CE - CEP 61887-582" */
export function declaracaoPropertyAddress(form: Pick<ItbiForm, 'imovel'>) {
  const { imovel } = form
  return join(
    [
      join([imovel.logradouro, imovel.numero], ', '),
      imovel.complemento,
      imovel.condominio && `COND. ${imovel.condominio}`,
      imovel.bairro,
      join([imovel.cidade, imovel.uf], ', '),
      imovel.cep && `CEP ${imovel.cep}`,
    ],
    ' - ',
  )
}

function dateLine(form: Pick<ItbiForm, 'dataRequerimento'>) {
  const match = form.dataRequerimento.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (!match) return 'FORTALEZA-CE, ____ DE ______________ DE ______.'
  return `FORTALEZA-CE, ${match[1]} DE ${MONTHS[Number(match[2]) - 1] ?? ''} DE ${match[3]}.`
}

/** Gera a declaração em PDF (A4). */
export async function buildDeclaracaoCaixaPdf(form: ItbiForm) {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([595.28, 841.89])
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const black = rgb(0, 0, 0)
  const left = 60
  const right = 535
  const width = right - left
  let y = 760

  const text = (value: string, x: number, at: number, opts: { font?: PDFFont; size?: number; maxWidth?: number } = {}) => {
    const font = opts.font ?? regular
    const content = encodable(font, value)
    if (!content) return
    let size = opts.size ?? 11
    if (opts.maxWidth) {
      while (size > 6 && font.widthOfTextAtSize(content, size) > opts.maxWidth) size -= 0.5
    }
    page.drawText(content, { x, y: at, size, font, color: black })
  }
  const centered = (value: string, at: number, font: PDFFont, size: number) => {
    const content = encodable(font, value)
    text(content, left + (width - font.widthOfTextAtSize(content, size)) / 2, at, { font, size })
  }
  const paragraph = (value: string, font = regular, size = 11, lineHeight = 16) => {
    for (const row of wrap(font, encodable(font, value), size, width)) {
      text(row, left, y, { font, size })
      y -= lineHeight
    }
  }

  centered('DECLARAÇÃO DE ITBI', y, bold, 14)
  y -= 22
  centered('FINANCIAMENTO JUNTO AO BANCO CAIXA ECONOMICA FEDERAL – CEF', y, bold, 11)
  y -= 16
  centered('SISTEMA FINANCEIRO DE HABITAÇÃO - SFH', y, bold, 11)
  y -= 44

  const avaliacao = plainMoney(form.valores.avaliacao ?? '')
  const venda = plainMoney(form.valores.compraVenda)
  paragraph(
    `Declaramos para devidos fins que ${buyersSentence(form)} financiamento para aquisição de Imóvel residencial, ` +
      `enquadrando-se na Modalidade ${modalidade(form)}, sendo que o valor de avaliação do Imóvel é de ` +
      `R$ ${avaliacao || '__________'} e compra e venda ${venda || '__________'}. Demais informações conforme descrito abaixo:`,
  )
  y -= 14
  paragraph(`Dados do imóvel: ${declaracaoPropertyAddress(form)}.`)
  y -= 14
  text('Vendedor (es) proprietário(s):', left, y, { font: bold })
  y -= 18
  for (const seller of filled(form.transmitentes)) {
    text(join([seller.nome, seller.cpfCnpj && `${documentLabel(seller)}: ${seller.cpfCnpj}`], ' – '), left + 10, y, { maxWidth: width - 10 })
    y -= 16
  }
  y -= 24

  // Tabela dos valores.
  const headers = ['Valor da Avaliação', 'Valor da Venda', 'Valor do Financiamento', 'Valor Não Financiado']
  const values = [avaliacao, venda, plainMoney(form.valores.financiado), plainMoney(form.valores.naoFinanciado)]
  const columnWidth = width / headers.length
  const rowHeight = 22
  const top = y + 14
  headers.forEach((header, index) => {
    text(header, left + index * columnWidth + 5, top - rowHeight + 7, { font: bold, size: 9, maxWidth: columnWidth - 10 })
    text(values[index] ?? '', left + index * columnWidth + 5, top - 2 * rowHeight + 7, { size: 10, maxWidth: columnWidth - 10 })
  })
  for (let index = 0; index <= 2; index += 1) {
    page.drawLine({ start: { x: left, y: top - index * rowHeight }, end: { x: right, y: top - index * rowHeight }, thickness: 0.6, color: black })
  }
  for (let index = 0; index <= headers.length; index += 1) {
    const x = left + index * columnWidth
    page.drawLine({ start: { x, y: top }, end: { x, y: top - 2 * rowHeight }, thickness: 0.6, color: black })
  }
  y = top - 2 * rowHeight - 50

  text(dateLine(form), left, y)
  y -= 40
  text('Atenciosamente,', left, y)
  y -= 80
  page.drawLine({ start: { x: left, y }, end: { x: left + 300, y }, thickness: 0.6, color: black })
  text(AGENCY, left, y - 16, { font: bold, size: 10 })

  for (const [index, row] of wrap(regular, encodable(regular, AGENCY_ADDRESS), 8, width).entries()) {
    text(row, left, 50 - index * 11, { size: 8 })
  }

  pdf.setTitle('Declaração de ITBI — CAIXA')
  pdf.setProducer('Effectus')
  return pdf.save()
}
