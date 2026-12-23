/**
 * Escritório da sala dos agentes: posição e movimento dos agentes. Quem está
 * trabalhando fica na mesa da sua sala; quem está parado vai para a copa.
 * O desenho em 3D fica em office3d.ts. Sem React aqui.
 */

export type AgentId = 'leitora' | 'robo' | 'carteiro' | 'validador' | 'triagem' | 'assistente' | 'seguranca'
export type Mood = 'working' | 'idle' | 'off' | 'error'

export type AgentTarget = {
  mood: Mood
  /** Segunda linha da etiqueta (o que está fazendo). */
  task: string
  /** Fala curta que aparece por cima da tarefa por alguns segundos. */
  flash: string | null
}

export type Point = [number, number]
type Waypoint = { to: Point; wait?: number; onArrive?: () => void }

export type AgentSim = {
  id: AgentId
  pos: Point
  path: Waypoint[]
  waiting: number
  carrying: boolean
  /** Para onde foi da última vez (mesa ou copa), para notar mudança de humor. */
  placedFor: Mood | null
  /** Na pausa do café com os colegas. */
  onBreak: boolean
  /** Segurando uma xícara de café. */
  cup: boolean
}

/** Tamanho do escritório, em ladrilhos. */
export const WIDTH = 24
export const DEPTH = 11
const SPEED = 2.4
const CORRIDOR_Y = 5.15
const COPA_Y = 7.1

/**
 * `inCopa`: a mesa fica no espaço aberto da copa (sem sala nem porta), então
 * o caminho até ela não passa pelo corredor.
 */
export const AGENTS: Record<
  AgentId,
  { name: string; color: string; robot?: boolean; inCopa?: boolean; desk: Point; door: number; sofa: Point }
> = {
  leitora: { name: 'Leitora de documentos', color: '#7F77DD', desk: [1, 2], door: 3.5, sofa: [4.55, 9.55] },
  robo: { name: 'Robô CAIXA Aqui', color: '#1D9E75', robot: true, desk: [7, 2], door: 9.5, sofa: [5.65, 9.55] },
  carteiro: { name: 'Leitor de e-mails', color: '#D85A30', desk: [13, 2], door: 14.5, sofa: [10.15, 9.55] },
  validador: { name: 'Validador de renda', color: '#378ADD', desk: [19, 2], door: 20.5, sofa: [11.25, 9.55] },
  triagem: { name: 'Agente de triagem', color: '#D4537E', inCopa: true, desk: [19.6, 7.4], door: 0, sofa: [13.05, 9.55] },
  assistente: { name: 'Assistente virtual', color: '#EF9F27', inCopa: true, desk: [14.4, 7], door: 0, sofa: [15.65, 10.15] },
  seguranca: { name: 'Agente de segurança', color: '#5F5E5A', inCopa: true, desk: [21.9, 8.9], door: 0, sofa: [18.65, 10.15] },
}

export const ROOMS: Array<[string, number, number]> = [
  ['DOCUMENTOS', 3, 0.2],
  ['CADASTRO CAIXA', 9, 0.2],
  ['COMUNICAÇÃO', 15, 0.2],
  ['VALIDAÇÃO DE RENDA', 21, 0.2],
  ['COPA', 7, 6.25],
  ['ATENDIMENTO', 14.6, 6.25],
  ['FALHAS E SEGURANÇA', 20.6, 6.25],
]

export const seatOf = (id: AgentId): Point => [AGENTS[id].desk[0] + 0.8, AGENTS[id].desk[1] + 1.25]
/** Ao lado da mesa de outro agente, para entregar um papel. */
const besideDesk = (id: AgentId): Point => [AGENTS[id].desk[0] + 2.05, AGENTS[id].desk[1] + 1.05]

export const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Caminho pelo corredor e pelas portas (sem atravessar paredes). */
function route(from: Point, fromId: AgentId | 'copa', to: Point, toId: AgentId | 'copa'): Point[] {
  const out: Point[] = []
  // Mesa na copa: anda direto, sem corredor.
  if (fromId !== 'copa' && AGENTS[fromId].inCopa) fromId = 'copa'
  if (toId !== 'copa' && AGENTS[toId].inCopa) toId = 'copa'
  if (fromId !== 'copa') {
    out.push([from[0], CORRIDOR_Y], [AGENTS[fromId].door, CORRIDOR_Y], [AGENTS[fromId].door, COPA_Y])
  }
  if (toId !== 'copa') {
    out.push([AGENTS[toId].door, COPA_Y], [AGENTS[toId].door, CORRIDOR_Y], [to[0], CORRIDOR_Y])
  }
  out.push(to)
  return out
}

/** Em que sala o agente está agora. */
function roomAt(pos: Point): AgentId | 'copa' {
  if (pos[1] > 6) return 'copa'
  return pos[0] < 6 ? 'leitora' : pos[0] < 12 ? 'robo' : pos[0] < 18 ? 'carteiro' : 'validador'
}

export function createSims(): Record<AgentId, AgentSim> {
  const make = (id: AgentId): AgentSim => ({
    id,
    pos: AGENTS[id].sofa,
    path: [],
    waiting: 0,
    carrying: false,
    placedFor: null,
    onBreak: false,
    cup: false,
  })
  return {
    leitora: make('leitora'),
    robo: make('robo'),
    carteiro: make('carteiro'),
    validador: make('validador'),
    triagem: make('triagem'),
    assistente: make('assistente'),
    seguranca: make('seguranca'),
  }
}

const atDesk = (mood: Mood) => mood !== 'idle'

/** Leva o agente ao lugar certo quando o humor muda (mesa ou copa). */
function place(sim: AgentSim, mood: Mood) {
  const wantsDesk = atDesk(mood)
  // Chegou trabalho no meio do café: larga a xícara e vai para a mesa.
  if (sim.onBreak && wantsDesk && !sim.carrying) {
    sim.path = []
    sim.waiting = 0
    sim.onBreak = false
    sim.cup = false
  }
  if (sim.path.length > 0 || sim.carrying) return
  if (sim.placedFor !== null && atDesk(sim.placedFor) === wantsDesk) return
  const target = wantsDesk ? seatOf(sim.id) : AGENTS[sim.id].sofa
  const firstTime = sim.placedFor === null
  sim.placedFor = mood
  if (firstTime) {
    sim.pos = target // ao abrir a página, já começa no lugar
    return
  }
  sim.path = route(sim.pos, roomAt(sim.pos), target, wantsDesk ? sim.id : 'copa').map((to) => ({ to }))
}

/** Um agente leva um papel até a mesa de outro e volta. */
export function deliver(
  sims: Record<AgentId, AgentSim>,
  from: AgentId,
  to: AgentId,
  mood: Mood,
  onArrive: () => void,
) {
  const sim = sims[from]
  if (sim.carrying) return
  const home = atDesk(mood) ? seatOf(from) : AGENTS[from].sofa
  const homeId: AgentId | 'copa' = atDesk(mood) ? from : 'copa'
  const go = route(sim.pos, roomAt(sim.pos), besideDesk(to), to)
  const back = route(besideDesk(to), to, home, homeId)
  sim.onBreak = false
  sim.cup = false
  sim.carrying = true
  sim.path = [
    ...go.slice(0, -1).map((point) => ({ to: point })),
    {
      to: go[go.length - 1],
      wait: 0.8,
      onArrive: () => {
        sim.carrying = false
        onArrive()
      },
    },
    ...back.map((point) => ({ to: point })),
  ]
}

/** Em frente à cafeteira (uma vaga por agente) e em volta da mesinha da copa. */
const COFFEE_MACHINE_X = 1.6
const COFFEE_LANE_Y = 7.65
const TABLE_SPOTS: Point[] = [
  [6.35, 8.55],
  [7.5, 7.65],
  [8.65, 8.55],
  [7.5, 9.45],
  [8.95, 9.3],
  [6.2, 7.7],
  [9.0, 7.75],
]

/** Agentes parados na copa, livres para uma pausa do café. */
export function idleForBreak(sims: Record<AgentId, AgentSim>, targets: Record<AgentId, AgentTarget>): AgentId[] {
  return (Object.keys(AGENTS) as AgentId[]).filter((id) => {
    const sim = sims[id]
    return targets[id].mood === 'idle' && !sim.carrying && !sim.onBreak && sim.path.length === 0 && roomAt(sim.pos) === 'copa'
  })
}

/** Os agentes pegam café na cafeteira e vão conversar em volta da mesinha. */
export function startCoffeeBreak(sims: Record<AgentId, AgentSim>, ids: AgentId[]) {
  ids.forEach((id) => {
    // Cada agente tem o seu lugar na mesinha: quem chega depois entra na roda sem trombar.
    const index = (Object.keys(AGENTS) as AgentId[]).indexOf(id)
    const sim = sims[id]
    const spot = TABLE_SPOTS[index % TABLE_SPOTS.length]
    const queueY = 7.25 + index * 0.4
    sim.onBreak = true
    sim.path = [
      { to: [sim.pos[0], queueY] },
      {
        to: [COFFEE_MACHINE_X, queueY],
        wait: 1.2,
        onArrive: () => {
          sim.cup = true
        },
      },
      { to: [spot[0], COFFEE_LANE_Y] },
      { to: spot },
    ]
  })
}

/** Já está na roda da mesinha (chegou e não está andando). */
export function chatting(sims: Record<AgentId, AgentSim>, id: AgentId) {
  const sim = sims[id]
  return sim.onBreak && sim.cup && sim.path.length === 0
}

/** Vai encher a xícara de novo na cafeteira e volta para a roda. */
export function refillCoffee(sims: Record<AgentId, AgentSim>, id: AgentId) {
  const sim = sims[id]
  if (!chatting(sims, id)) return
  const spot: Point = [...sim.pos]
  const queueY = 7.25 + (Object.keys(AGENTS) as AgentId[]).indexOf(id) * 0.4
  sim.path = [
    { to: [spot[0], COFFEE_LANE_Y] },
    { to: [COFFEE_MACHINE_X, queueY], wait: 1.5 },
    { to: [spot[0], COFFEE_LANE_Y] },
    { to: spot },
  ]
}

/** Fim do café: cada um volta para o seu lugar no sofá. */
export function endCoffeeBreak(sims: Record<AgentId, AgentSim>) {
  for (const sim of Object.values(sims)) {
    if (!sim.onBreak) continue
    const last = sim.path[sim.path.length - 1]?.to ?? sim.pos
    const sofa = AGENTS[sim.id].sofa
    sim.path.push(
      { to: [last[0], COFFEE_LANE_Y] },
      { to: [sofa[0], COFFEE_LANE_Y] },
      {
        to: sofa,
        onArrive: () => {
          sim.onBreak = false
          sim.cup = false
        },
      },
    )
  }
}

export function onBreak(sims: Record<AgentId, AgentSim>, id: AgentId) {
  return sims[id].onBreak
}

export function step(sims: Record<AgentId, AgentSim>, targets: Record<AgentId, AgentTarget>, dt: number) {
  for (const sim of Object.values(sims)) {
    place(sim, targets[sim.id].mood)

    if (sim.waiting > 0) {
      sim.waiting -= dt
      continue
    }

    const next = sim.path[0]
    if (!next) continue
    const gap = distance(sim.pos, next.to)
    const move = SPEED * dt

    if (gap <= move) {
      sim.pos = [...next.to]
      sim.path.shift()
      next.onArrive?.()
      sim.waiting = next.wait ?? 0
    } else {
      sim.pos = [sim.pos[0] + ((next.to[0] - sim.pos[0]) / gap) * move, sim.pos[1] + ((next.to[1] - sim.pos[1]) / gap) * move]
    }
  }
}

export const TAG_HEIGHT = 32
const TAG_GAP = 4

export type TagBox = { left: number; top: number; width: number; anchorX: number; anchorY: number }

/**
 * Etiquetas que se encostam (agentes lado a lado, como no sofá da copa)
 * sobem uma acima da outra; a de quem está mais à frente fica embaixo.
 */
export function layoutTags(boxes: TagBox[]): TagBox[] {
  const order = boxes.map((box, index) => ({ box: { ...box }, index })).sort((a, b) => b.box.anchorY - a.box.anchorY)
  const placed: TagBox[] = []

  for (const item of order) {
    let moved = true
    while (moved) {
      moved = false
      for (const other of placed) {
        // Folga de 0,01 px: sem ela, um arredondamento da conta pode achar
        // colisão com a etiqueta que acabou de ser empurrada e ficar em laço.
        const overlapX = item.box.left < other.left + other.width + TAG_GAP && other.left < item.box.left + item.box.width + TAG_GAP
        const overlapY =
          item.box.top < other.top + TAG_HEIGHT + TAG_GAP - 0.01 && other.top < item.box.top + TAG_HEIGHT + TAG_GAP - 0.01
        if (overlapX && overlapY) {
          item.box.top = other.top - TAG_HEIGHT - TAG_GAP
          moved = true
        }
      }
    }
    placed.push(item.box)
  }

  return order.sort((a, b) => a.index - b.index).map((item) => item.box)
}

/** Segunda linha da etiqueta: o que está fazendo (ou a fala do momento). */
export function tagText(sim: AgentSim, target: AgentTarget) {
  const line = sim.carrying ? 'levando um documento' : target.flash ?? (sim.onBreak ? '' : target.task)
  return line.length > 38 ? `${line.slice(0, 37)}…` : line
}
