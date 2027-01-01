import { describe, expect, it } from 'vitest'
import { splitPending } from '../src/pages/propostas/lib/proposalListUtils'
import { nameWithExtension } from '../src/lib/deviceFiles'
import { draftClientName } from '../src/pages/home/lib/proposalDraft'
import { inboxToFile } from '../src/lib/iphoneShortcut'
import { acceptedInProposal, orderForReceiving, withoutRepeated } from '../src/pages/receber/receberUtils'
import type { ProposalListItem } from '../src/pages/propostas/types/proposal-list-item'

describe('documentos recebidos pelo celular', () => {
  it('põe a extensão só quando falta', () => {
    expect(nameWithExtension('RG da cliente', 'application/pdf')).toBe('RG da cliente.pdf')
    expect(nameWithExtension('Extrato 12.2026', 'application/pdf')).toBe('Extrato 12.2026.pdf')
    expect(nameWithExtension('IMG-0001.jpg', 'image/jpeg')).toBe('IMG-0001.jpg')
    expect(nameWithExtension('', 'image/png')).toBe('documento.png')
    expect(nameWithExtension('planilha', 'text/csv')).toBe('planilha')
  })

  it('atalho do iPhone: refaz o arquivo e não repete o que já estava no celular', async () => {
    const sent = { id: '1', name: 'Extrato João.pdf', type: 'application/pdf', receivedAt: 1000, contentBase64: 'JVBERi0xw6c=' }
    const file = inboxToFile(sent)
    expect([file.name, file.type, file.lastModified, await file.text()]).toEqual(['Extrato João.pdf', 'application/pdf', 1000, '%PDF-1ç'])
    const other = inboxToFile({ ...sent, name: 'rg.jpg' })
    expect(withoutRepeated([file, other, inboxToFile(sent)]).map((item) => item.name)).toEqual(['Extrato João.pdf', 'rg.jpg'])
  })

  it('mostra as pendentes primeiro e depois as mais novas', () => {
    const item = (proposalCode: string, status: ProposalListItem['status'], createdAt: string) =>
      ({ proposalCode, status, createdAt }) as ProposalListItem
    const items = [
      item('PROP-1', 'aprovado', '2026-12-01'),
      item('PROP-2', 'pendente', '2026-11-01'),
      item('PROP-3', 'em_analise', '2026-12-20'),
      item('PROP-4', 'pendente', '2026-12-10'),
    ]
    expect(orderForReceiving(items).map((row) => row.proposalCode)).toEqual(['PROP-4', 'PROP-2', 'PROP-3', 'PROP-1'])
    const { pending, others } = splitPending(items)
    expect([pending, others].map((group) => group.map((row) => row.proposalCode))).toEqual([['PROP-4', 'PROP-2'], ['PROP-3', 'PROP-1']])
  })

  it('só há rascunho para continuar quando existe nome ou CPF', () => {
    expect(draftClientName(null)).toBeNull()
    expect(draftClientName({ clientName: ' ', propertyType: 'Novo' })).toBeNull()
    expect(draftClientName({ clientName: ' MARIA TESTE ' })).toBe('MARIA TESTE')
    expect(draftClientName({ clientCpf: '000.000.000-00' })).toBe('')
  })

  it('a proposta aceita os mesmos tipos da tela dela', () => {
    expect(['pdf', 'jpg', 'jpeg', 'png', 'docx', ''].map(acceptedInProposal)).toEqual([true, true, true, true, false, false])
  })
})
