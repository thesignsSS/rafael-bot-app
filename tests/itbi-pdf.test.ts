import { readFile } from 'node:fs/promises'
import { PDFDocument, PDFPage } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { buildDeclaracaoCaixaPdf } from '../src/pages/propostas/lib/itbi/declaracaoItbiCaixa'
import { fillItbiPdf } from '../src/pages/propostas/lib/itbi/fillItbiPdf'
import { ITBI_TEMPLATES } from '../src/pages/propostas/lib/itbi/itbiTemplates'
import { buildOficioSfhPdf } from '../src/pages/propostas/lib/itbi/oficioSfh'
import type { ItbiForm } from '../src/pages/propostas/lib/itbi/itbiTypes'
import { CONSTRUTORA, JOAO, MARIA, itbiForm } from './itbi-form'

const readTemplate = (file: string) => readFile(new URL(`../public${file}`, import.meta.url))

async function fill(id: string, form: ItbiForm) {
  const template = ITBI_TEMPLATES.find((item) => item.id === id)!
  const { bytes } = await fillItbiPdf(await readTemplate(template.file), template, form)
  const fields = (await PDFDocument.load(bytes)).getForm()
  return {
    text: (name: string) => fields.getTextField(name).getText() ?? '',
    checked: (name: string) => fields.getCheckBox(name).isChecked(),
    allTexts: () => fields.getFields().flatMap((field) => ('getText' in field ? [(field as { getText(): string | undefined }).getText() ?? ''] : [])),
  }
}

/** Textos escritos na página (o pdf-lib não lê de volta o texto de um PDF). */
async function written(build: () => Promise<Uint8Array>) {
  const draw = vi.spyOn(PDFPage.prototype, 'drawText')
  const bytes = await build()
  return { texts: draw.mock.calls.map(([text]) => text), pages: (await PDFDocument.load(bytes)).getPageCount() }
}

describe('modelos das prefeituras', () => {
  it.each(ITBI_TEMPLATES.map((template) => [template.id, template] as const))(
    '%s: o PDF tem todos os campos e nada é escrito fora da página',
    async (_id, template) => {
      const original = await readTemplate(template.file)
      const { missingFields, bytes } = await fillItbiPdf(original, template, itbiForm({ adquirentes: [MARIA, JOAO] }))
      expect(missingFields).toEqual([])

      const pages = (await PDFDocument.load(bytes)).getPages()
      for (const slot of template.slots) {
        if (!('page' in slot)) continue
        const { width, height } = pages[slot.page].getSize()
        expect(slot.x + ('w' in slot ? slot.w : 0)).toBeLessThanOrEqual(width)
        expect(slot.y).toBeLessThan(height)
      }
    },
  )

  it('Fortaleza: preenche pessoas, valores e data', async () => {
    const pdf = await fill('fortaleza', itbiForm({ imovel: { cidade: 'FORTALEZA' } }))
    expect(pdf.text('Texto1')).toBe('MARIA TESTE')
    expect(pdf.text('Texto2')).toBe('CONSTRUTORA FICTICIA LTDA')
    expect(pdf.text('Valor financiado SFH')).toBe('R$ 160.000,00')
    expect(pdf.text('Valor não financiado')).toBe('R$ 40.000,00')
    expect(pdf.text('VALOR TOTAL DECLARADO')).toBe('R$ 200.000,00')
    expect([pdf.text('de'), pdf.text('de_2'), pdf.text('undefined')]).toEqual(['05', 'março', '2027'])
  })

  it('Fortaleza: o responsável pelas informações fica em branco', async () => {
    const pdf = await fill('fortaleza', itbiForm({ imovel: { cidade: 'FORTALEZA' } }))
    expect(pdf.allTexts().filter((text) => text === 'MARIA TESTE')).toHaveLength(1)
  })

  it('Fortaleza: os outros compradores vão no verso, com a parte de cada um', async () => {
    const pdf = await fill('fortaleza', itbiForm({ adquirentes: [MARIA, JOAO], imovel: { cidade: 'FORTALEZA' } }))
    expect(pdf.text('NomeRazão Social_4')).toBe('JOAO EXEMPLO DA SILVA')
    expect(pdf.text('Texto10')).toBe('222.222.222-22')
    expect(pdf.text('fill_3')).toBe('50%')
    expect(pdf.text('NomeRazão Social')).toBe('')
    expect(pdf.text('fill_2')).toBe('')
  })

  it('Caucaia: marca só uma opção do Minha Casa Minha Vida', async () => {
    for (const pmcmv of [true, false]) {
      const pdf = await fill('caucaia', itbiForm({ pmcmv, imovel: { cidade: 'CAUCAIA' } }))
      expect([pdf.checked('Check Box1'), pdf.checked('Check Box2')]).toEqual([pmcmv, !pmcmv])
    }
  })
})

describe('papéis gerados pelo site', () => {
  it('ofício de Pacajus leva os valores e o total do ITBI', async () => {
    const { texts, pages } = await written(() => buildOficioSfhPdf(itbiForm()))
    expect(pages).toBe(1)
    expect(texts).toEqual(
      expect.arrayContaining(['MARIA TESTE', 'CONSTRUTORA FICTICIA LTDA', 'R$ 160.000,00', 'R$ 40.000,00', 'TOTAL ITBI', 'R$ 1.600,00']),
    )
    expect(texts).toContain('Fortaleza - CE, 05 de março de 2027.')
  })

  it('declaração da CAIXA leva todos os vendedores e a tabela de valores', async () => {
    const form = itbiForm({ transmitentes: [CONSTRUTORA, JOAO], imovel: { cidade: 'CAUCAIA' } })
    const { texts, pages } = await written(() => buildDeclaracaoCaixaPdf(form))
    expect(pages).toBe(1)
    expect(texts).toEqual(
      expect.arrayContaining([
        'CONSTRUTORA FICTICIA LTDA – CNPJ: 11.111.111/0001-11',
        'JOAO EXEMPLO DA SILVA – CPF: 222.222.222-22',
        '210.000,00',
        '200.000,00',
        '160.000,00',
        '40.000,00',
        'FORTALEZA-CE, 05 DE MARÇO DE 2027.',
      ]),
    )
  })

  it('sem data, deixa a linha para preencher à mão', async () => {
    const { texts } = await written(() => buildOficioSfhPdf(itbiForm({ dataRequerimento: '' })))
    expect(texts).toContain('Fortaleza - CE, ____ de ______________ de ______.')
  })
})
