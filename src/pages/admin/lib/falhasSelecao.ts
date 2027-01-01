import { type Incident, OPEN_STATUSES } from './incidentsApi'

type Selectable = Pick<Incident, 'id' | 'status' | 'diagnosis'>

/** Só as abertas que estão aparecendo na lista: o que o filtro esconde nunca é marcado. */
export function selectedOnScreen<T extends Selectable>(shown: T[], selected: ReadonlySet<string>): T[] {
  return shown.filter((item) => OPEN_STATUSES.includes(item.status) && selected.has(item.id))
}

/** O recado escrito para várias não apaga o diagnóstico que cada uma já tinha. */
export function noteForMany(item: Pick<Incident, 'diagnosis'>, note: string): string | undefined {
  const text = note.trim()
  if (!text) return undefined
  return [item.diagnosis?.trim(), text].filter(Boolean).join('\n')
}

/** Uma de cada vez; se uma falhar, segue com as outras e devolve as que faltaram. */
export async function resolveMany<T extends Selectable>(
  items: T[],
  note: string,
  resolve: (item: T, diagnosis: string | undefined) => Promise<unknown>,
): Promise<{ done: number; failed: T[]; error: string | null }> {
  let done = 0
  let error: string | null = null
  const failed: T[] = []
  for (const item of items) {
    try {
      await resolve(item, noteForMany(item, note))
      done += 1
    } catch (cause) {
      failed.push(item)
      error ??= cause instanceof Error ? cause.message : 'Não foi possível mudar a situação.'
    }
  }
  return { done, failed, error }
}
