import { readFile } from 'node:fs/promises'
import { deflateSync } from 'node:zlib'
import { PDFDocument, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { fillItbiPdf } from '../src/pages/propostas/lib/itbi/fillItbiPdf'
import { checkedFiles, itemStatus, pendingItems, uploadScope, type ItbiFolder, type ItbiFolderItem } from '../src/pages/propostas/lib/itbi/itbiFolder'
import { ITBI_TEMPLATES } from '../src/pages/propostas/lib/itbi/itbiTemplates'
import { joinItbiFiles } from '../src/pages/propostas/lib/itbi/joinItbiFiles'
import { MARIA, itbiForm } from './itbi-form'

const stamp = { by: 'Admin', at: '2026-12-30T12:00:00Z' }
const item = (key: string, change: Partial<ItbiFolderItem> = {}): ItbiFolderItem => ({
  key, label: key, required: true, documents: [], checked: null, skipped: null, findings: [], ...change,
})
const folder = (items: ItbiFolderItem[]): ItbiFolder => ({
  city: 'FORTALEZA', knownCity: true, link: '', notes: '', espelho: 'espelho.pdf', unread: 0, items,
  documents: ['a.pdf', 'b.JPG', 'c.pdf'].map((id) => ({ id, name: id, contentType: 'application/pdf', item: null, read: true })),
})

async function pdf(pages = 1) {
  const document = await PDFDocument.create()
  for (let page = 0; page < pages; page++) document.addPage().drawText('teste', { font: await document.embedFont(StandardFonts.Helvetica) })
  return document.save()
}

/** JPG de 1 ponto, só para o pdf-lib aceitar. */
const JPG = new Uint8Array(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AR//Z', 'base64'))
const photo = (width: number, height: number) => async () => ({ bytes: JPG, width, height })

describe('pasta do ITBI', () => {
  it('só libera o arquivo único com todo obrigatório conferido ou dispensado', () => {
    const value = folder([
      item('requerimento', { documents: ['a.pdf'] }),
      item('laudo'),
      item('comprador_certidao', { skipped: stamp }),
      item('contrato', { required: false }),
    ])
    expect(value.items.map(itemStatus)).toEqual(['review', 'missing', 'skipped', 'optional'])
    expect(pendingItems(value).map((entry) => entry.key)).toEqual(['requerimento', 'laudo'])
  })

  it('leva só os conferidos, na ordem e com nome numerado', () => {
    const value = folder([
      item('Requerimento', { documents: ['c.pdf'], checked: stamp }),
      item('RG', { documents: ['a.pdf', 'b.JPG'], checked: stamp }),
      item('Contrato', { required: false, documents: ['x'] }),
    ])
    expect(checkedFiles(value).map((file) => file.name)).toEqual(['01 - Requerimento.pdf', '02 - RG 1.pdf', '03 - RG 2.jpg'])
  })

  it('anexo novo entra na aba certa da proposta', () => {
    expect(['vendedor_identidade', 'matricula', 'requerimento'].map(uploadScope)).toEqual(['seller', 'property', 'proposal'])
  })
})

describe('juntar em um arquivo só', () => {
  it('PDF página por página e foto em folha A4, deitada quando a foto é deitada', async () => {
    const { bytes, pages } = await joinItbiFiles([{ name: 'a.pdf', bytes: await pdf(3) }, { name: 'foto.jpg', bytes: JPG }], photo(2000, 1000))
    expect(pages).toBe(4)
    const last = (await PDFDocument.load(bytes)).getPages()[3]!
    expect(last.getWidth()).toBeGreaterThan(last.getHeight())
  })

  it('arquivo com defeito ou de outro tipo para tudo e diz qual é', async () => {
    const good = { name: 'a.pdf', bytes: await pdf() }
    await expect(joinItbiFiles([good, { name: 'ruim.pdf', bytes: Buffer.from('%PDF-1.4 quebrado') }])).rejects.toThrow('"ruim.pdf"')
    await expect(joinItbiFiles([good, { name: 'texto.docx', bytes: Buffer.from('PK..') }])).rejects.toThrow('não é PDF nem foto')
    await expect(joinItbiFiles([{ name: 'foto.jpg', bytes: JPG }], async () => { throw new Error('x') })).rejects.toThrow('a foto "foto.jpg"')
  })

  it.each(ITBI_TEMPLATES.filter((template) => ['fortaleza', 'itaitinga', 'eusebio', 'pacajus'].includes(template.id)).map((template) => [template.id, template] as const))(
    '%s: os campos preenchidos do requerimento continuam no arquivo único',
    async (_id, template) => {
      const { bytes } = await fillItbiPdf(await readFile(new URL(`../public${template.file}`, import.meta.url)), template, itbiForm({ adquirentes: [MARIA] }))
      const { bytes: joined } = await joinItbiFiles([{ name: 'itbi.pdf', bytes }])
      const document = await PDFDocument.load(joined)
      const widgets = document.getPages().flatMap((page) => page.node.Annots()?.asArray() ?? [])
      expect(widgets).toHaveLength(0)
      const drawn = document.context.enumerateIndirectObjects().flatMap(([, value]) =>
        value instanceof PDFRawStream && value.dict.lookup(PDFName.of('Subtype'))?.toString() !== '/Image'
          ? [Buffer.from(safeDecode(value)).toString('latin1')]
          : [],
      ).join('\n')
      const hex = Buffer.from('MARIA', 'latin1').toString('hex').toUpperCase()
      expect(drawn.toUpperCase().includes(hex) || drawn.includes('MARIA')).toBe(true)
    },
  )
})

function safeDecode(stream: PDFRawStream): Uint8Array {
  try {
    return decodePDFRawStream(stream).decode()
  } catch {
    return deflateSync(new Uint8Array())
  }
}
