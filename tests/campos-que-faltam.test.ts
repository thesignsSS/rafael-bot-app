import { describe, expect, it } from 'vitest'
import { summarizeMissing } from '../src/pages/propostas/lib/caixaMissing'
import { CAIXA_FIELD_GROUPS } from '../src/pages/propostas/lib/caixaRegistrationApi'

const known = CAIXA_FIELD_GROUPS.flatMap((group) => group.fields)

describe('o que falta no Cadastro CAIXA', () => {
  it('conta só o que aparece destacado: 2 campos vazios e 3 pontos a conferir (PROP-621)', () => {
    const summary = summarizeMissing(
      [
        'Renda: veio retificadora sem a original',
        'Declaração de imposto de renda entregue em 07/2026: não é aceita',
        '2ª renda: Declaração de imposto de renda entregue em 07/2026: não é aceita',
        'Data de Admissão',
        'Data de Admissão (2ª renda)',
      ],
      known,
    )
    expect(summary.title).toBe('Falta preencher 2 campos e conferir 3 pontos')
    expect([...summary.fields].sort()).toEqual([
      'Alertas da Renda',
      'Data de Admissão',
      'Data de Admissão (2ª renda)',
      'Data do Comprovante de Renda',
      'Data do Comprovante de Renda (2ª renda)',
    ])
    expect(summary.notes).toHaveLength(3)
  })

  it('CEP e regime de bens destacam o campo; frase sem campo continua aparecendo', () => {
    const summary = summarizeMissing(['Conferir: o CEP não existe', 'Estado Civil (regime de bens)', 'algo novo do servidor'], known)
    expect([...summary.fields]).toEqual(['Alertas do Cadastro', 'Estado Civil'])
    expect(summary.title).toBe('Falta conferir 3 pontos')
    expect(summarizeMissing(['CEP'], known).title).toBe('Falta preencher 1 campo')
    expect(summarizeMissing([], known).title).toBe('')
  })
})
