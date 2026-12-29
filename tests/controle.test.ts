import { describe, expect, it } from 'vitest'
import type { ControlColumn, ControlRow } from '../src/pages/controle/controleApi'
import { controlMonths, deadlineOf, fitZoom, formatCell, matchesSearch, sortByDate, stepZoom, toExcelCsv } from '../src/pages/controle/controleUtils'

const row = (values: ControlRow['values']): ControlRow => ({
  controlId: null,
  proposalId: 'p1',
  proposalCode: 'PROP-900',
  values,
  manual: [],
})
const column = (key: string, type: ControlColumn['type']): ControlColumn => ({ key, label: key, type, editable: true })

describe('controle', () => {
  it('meses do primeiro até o atual, inclusive na virada do ano', () => {
    expect(controlMonths('2026-12', '2026-12-29')).toEqual(['2026-12'])
    expect(controlMonths('2026-12', '2027-02-01')).toEqual(['2027-02', '2027-01', '2026-12'])
  })

  it('prazo vencido, perto de vencer e o que não importa mais', () => {
    const due = (value: string, etapa = 'engenharia') =>
      deadlineOf(row({ matriculaVencimento: value, etapa }), 'matriculaVencimento', '2026-12-29')
    expect(due('2026-12-28')).toBe('expired')
    expect(due('2026-12-29')).toBe('soon')
    expect(due('2027-01-03')).toBe('soon')
    expect(due('2027-01-04')).toBeNull()
    expect(due('2026-12-28', 'registro')).toBeNull()
    expect(deadlineOf(row({ dataAssinatura: '2026-12-01' }), 'dataAssinatura', '2026-12-29')).toBeNull()
  })

  it('mostra os valores no formato brasileiro', () => {
    expect(formatCell(column('formal1', 'money'), 4798.61)).toBe('4.798,61')
    expect(formatCell(column('tresAnos', 'yesno'), false)).toBe('Não')
    expect(formatCell(column('data', 'date'), '2026-12-10')).toBe('10/12/2026')
    expect(formatCell(column('cpf', 'text'), '01234567890')).toBe('012.345.678-90')
    expect(formatCell(column('etapa', 'stage'), 'aguardando_reserva')).toBe('Aguardando Reserva')
    expect(formatCell(column('restricao', 'text'), null)).toBe('')
  })

  it('tamanho da tabela: cabe na largura e muda de 10 em 10%', () => {
    expect(fitZoom(1900, 2500)).toBe(0.76)
    expect(fitZoom(1900, 1500)).toBe(1)
    expect(fitZoom(300, 3000)).toBe(0.3)
    expect(fitZoom(0, 0)).toBe(1)
    expect([stepZoom(0.76, -1), stepZoom(0.76, 1), stepZoom(0.7, -1), stepZoom(0.7, 1)]).toEqual([0.7, 0.8, 0.6, 0.8])
    expect([stepZoom(0.3, -1), stepZoom(2, 1)]).toEqual([0.3, 2])
  })

  it('ordena pela data nos dois sentidos, com quem não tem data no fim', () => {
    const line = (proposalCode: string | null, data: string | null) =>
      ({ controlId: null, proposalId: proposalCode, proposalCode, manual: [], values: { data } }) as ControlRow
    const rows = [line('PROP-100', '2026-12-02'), line(null, null), line('PROP-99', '2026-12-02'), line('PROP-7', '2026-11-30')]
    const codes = (order: 'asc' | 'desc') => sortByDate(rows, order).map((row) => row.proposalCode)
    expect(codes('asc')).toEqual(['PROP-7', 'PROP-99', 'PROP-100', null])
    expect(codes('desc')).toEqual(['PROP-100', 'PROP-99', 'PROP-7', null])
  })

  it('busca sem acento, por CPF e por proposta', () => {
    const item = row({ nome: 'João Exemplo', cpf: '01234567890', corretor: 'Corretor Teste' })
    expect(matchesSearch(item, 'joao')).toBe(true)
    expect(matchesSearch(item, '012.345')).toBe(true)
    expect(matchesSearch(item, 'prop-900')).toBe(true)
    expect(matchesSearch(item, 'maria')).toBe(false)
  })

  it('arquivo do Excel protege fórmula e separador', () => {
    const csv = toExcelCsv([column('restricao', 'text')], [row({ restricao: '=1+1' }), row({ restricao: 'a;"b"' })])
    expect(csv).toBe('\uFEFFProposta;restricao\r\nPROP-900;\'=1+1\r\nPROP-900;"a;""b"""')
  })
})
