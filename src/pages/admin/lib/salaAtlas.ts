import { supabase } from '../../../lib/supabase'
import type { AgentId } from './isoOffice'

/**
 * Desenhos da sala dos agentes (pixel art isométrica de pacotes comprados).
 * A licença não deixa publicar os arquivos soltos e o repositório é público,
 * então eles ficam num bucket privado do Supabase (só admin lê) e a página
 * baixa de lá: sala.png (todos os desenhos num atlas só) e sala.json (onde
 * fica cada desenho, o pé de cada pessoa e o encaixe de cada móvel).
 */
export const SALA_BUCKET = 'sala-agentes'

/** [x, y, largura, altura, deslocamento x, deslocamento y] dentro do atlas. */
export type AtlasFrame = [number, number, number, number, number, number]

export type SalaAtlas = {
  image: CanvasImageSource
  frames: Record<string, AtlasFrame>
  /** Pessoas: ponto do pé no quadro e os clipes (quadros e velocidade). */
  chars: Record<AgentId, { anchor: [number, number]; clips: Record<string, { frames: number; fps: number }> }>
  /** Móveis: ponto de encaixe no chão e a área que ocupam (cm). */
  objects: Record<string, { kind: string; anchor: [number, number]; footprint: [number, number] }>
}

async function download(path: string) {
  const { data, error } = await supabase.storage.from(SALA_BUCKET).download(path)
  if (error || !data) throw new Error(`Desenho da sala não encontrado (${path}).`)
  return data
}

export async function loadSalaAtlas(): Promise<SalaAtlas> {
  const [png, json] = await Promise.all([download('sala.png'), download('sala.json')])
  const meta = JSON.parse(await json.text()) as Omit<SalaAtlas, 'image'>
  const image = await createImageBitmap(png)
  return { ...meta, image }
}
