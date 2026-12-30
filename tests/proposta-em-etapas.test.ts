import { describe, expect, it } from 'vitest'
import { missingItems, toProposalStep } from '../src/pages/home/lib/proposalSteps'

const complete = {
  clientName: 'MARIA TESTE',
  clientCpf: '000.000.000-00',
  clientPhone: '(85) 90000-0000',
  clientEmail: 'maria@exemplo.com',
  propertyState: 'CE',
  city: 'Fortaleza',
  selectedBank: 'Caixa',
  files: [new File(['x'], 'rg.pdf')],
}

describe('Nova Proposta em etapas', () => {
  it('não falta nada quando o obrigatório está preenchido', () => {
    expect(missingItems(complete)).toEqual([])
  })

  it('aponta a etapa de cada item que falta, na ordem do envio', () => {
    const empty = { clientName: ' ', clientCpf: '', clientPhone: '', clientEmail: '', propertyState: '', city: '', selectedBank: '', files: [] }
    expect(missingItems(empty).map((item) => item.step)).toEqual([1, 1, 1, 1, 2, 2, 2, 3])
  })

  it('e-mail incompleto também impede o envio', () => {
    expect(missingItems({ ...complete, clientEmail: 'maria@' })).toEqual([{ step: 1, message: 'Digite um e-mail válido.' }])
  })

  it('só aceita etapas que existem', () => {
    expect(['3', 4, '0', '5', '1.5', null, undefined, 'x'].map(toProposalStep)).toEqual([3, 4, 1, 1, 1, 1, 1, 1])
  })
})
