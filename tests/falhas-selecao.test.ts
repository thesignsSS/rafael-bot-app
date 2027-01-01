import { describe, expect, it, vi } from 'vitest'
import { noteForMany, resolveMany, selectedOnScreen } from '../src/pages/admin/lib/falhasSelecao'

const falha = (id: string, status = 'nova', diagnosis: string | null = null) => ({ id, status, diagnosis }) as never as {
  id: string
  status: 'nova'
  diagnosis: string | null
}

describe('marcar várias falhas', () => {
  it('só vale para as abertas que aparecem na lista', () => {
    const shown = [falha('a'), falha('b', 'investigada'), falha('c', 'resolvida'), falha('d')]
    const selected = new Set(['a', 'b', 'c', 'escondida-pelo-filtro'])
    expect(selectedOnScreen(shown, selected).map((item) => item.id)).toEqual(['a', 'b'])
  })

  it('recado vazio não mexe no diagnóstico; recado escrito entra embaixo dele', () => {
    expect(noteForMany({ diagnosis: 'Já investigado' }, '  ')).toBeUndefined()
    expect(noteForMany({ diagnosis: 'Já investigado' }, 'varredura')).toBe('Já investigado\nvarredura')
    expect(noteForMany({ diagnosis: null }, 'varredura')).toBe('varredura')
  })

  it('se uma falhar, segue com as outras e diz qual faltou', async () => {
    const resolve = vi.fn(async (item: { id: string }) => {
      if (item.id === 'b') throw new Error('sem conexão')
    })
    const result = await resolveMany([falha('a'), falha('b'), falha('c')], '', resolve)
    expect(resolve).toHaveBeenCalledTimes(3)
    expect(result).toMatchObject({ done: 2, error: 'sem conexão' })
    expect(result.failed.map((item) => item.id)).toEqual(['b'])
  })
})
