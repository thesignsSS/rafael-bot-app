/**
 * Escritório isométrico da sala dos agentes: desenho (SVG em texto) e
 * movimento dos agentes. Quem está trabalhando fica na mesa da sua sala;
 * quem está parado vai para a copa. Sem React aqui: a página chama
 * `renderOffice` a cada quadro.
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

type Point = [number, number]
type Waypoint = { to: Point; wait?: number; onArrive?: () => void }

type AgentSim = {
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

const TILE = 26
const ORIGIN_X = 318
const ORIGIN_Y = 96
const WIDTH = 24
const DEPTH = 11
/** Largura do desenho (viewBox da página). */
export const VIEW_WIDTH = 960
export const VIEW_HEIGHT = 580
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
  leitora: { name: 'Leitora de documentos', color: '#7F77DD', desk: [1, 2], door: 3.25, sofa: [4.55, 9.55] },
  robo: { name: 'Robô CAIXA Aqui', color: '#1D9E75', robot: true, desk: [7, 2], door: 9, sofa: [5.65, 9.55] },
  carteiro: { name: 'Leitor de e-mails', color: '#D85A30', desk: [13, 2], door: 14.75, sofa: [10.15, 9.55] },
  validador: { name: 'Validador de renda', color: '#378ADD', desk: [19, 2], door: 20.75, sofa: [11.25, 9.55] },
  triagem: { name: 'Agente de triagem', color: '#D4537E', inCopa: true, desk: [19.6, 7.4], door: 0, sofa: [13.05, 9.55] },
  assistente: { name: 'Assistente virtual', color: '#EF9F27', inCopa: true, desk: [14.4, 7], door: 0, sofa: [15.65, 10.15] },
  seguranca: { name: 'Agente de segurança', color: '#5F5E5A', inCopa: true, desk: [21.9, 8.9], door: 0, sofa: [18.65, 10.15] },
}

const ROOMS: Array<[string, number, number]> = [
  ['DOCUMENTOS', 3, 0.2],
  ['CADASTRO CAIXA', 9, 0.2],
  ['COMUNICAÇÃO', 15, 0.2],
  ['VALIDAÇÃO DE RENDA', 21, 0.2],
  ['COPA', 7, 6.25],
  ['ATENDIMENTO', 14.6, 6.25],
  ['FALHAS E SEGURANÇA', 20.6, 6.25],
]

const seatOf = (id: AgentId): Point => [AGENTS[id].desk[0] + 0.8, AGENTS[id].desk[1] + 1.25]
/** Ao lado da mesa de outro agente, para entregar um papel. */
const besideDesk = (id: AgentId): Point => [AGENTS[id].desk[0] + 2.05, AGENTS[id].desk[1] + 1.05]

function escapeXml(text: string) {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
}

function project(x: number, y: number, z = 0): Point {
  return [ORIGIN_X + (x - y) * TILE, ORIGIN_Y + ((x + y) * TILE) / 2 - z * TILE]
}

function points(list: Point[]) {
  return list.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(' ')
}

function shade(hex: string, factor: number) {
  const value = parseInt(hex.slice(1), 16)
  const channel = (shift: number) => Math.min(255, Math.round(((value >> shift) & 255) * factor))
  return `rgb(${channel(16)},${channel(8)},${channel(0)})`
}

function box(x: number, y: number, z: number, w: number, d: number, h: number, color: string, opacity = 1) {
  const top = [project(x, y, z + h), project(x + w, y, z + h), project(x + w, y + d, z + h), project(x, y + d, z + h)]
  const left = [project(x, y + d, z), project(x + w, y + d, z), project(x + w, y + d, z + h), project(x, y + d, z + h)]
  const right = [project(x + w, y, z), project(x + w, y + d, z), project(x + w, y + d, z + h), project(x + w, y, z + h)]
  const fade = opacity < 1 ? ` opacity="${opacity}"` : ''
  return (
    `<polygon points="${points(left)}" fill="${shade(color, 0.72)}"${fade}/>` +
    `<polygon points="${points(right)}" fill="${shade(color, 0.55)}"${fade}/>` +
    `<polygon points="${points(top)}" fill="${color}"${fade}/>`
  )
}

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1])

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

type Drawable = { depth: number; svg: string }

/** Visual de escritório em pixel art: carpete azul, baias cinza, mesas de madeira e cadeiras azuis. */
const PALETTE = {
  carpetA: '#3f4666',
  carpetB: '#3b4260',
  carpetLine: '#353b57',
  backWall: '#d8d3c4',
  wallTrim: '#8f8a7d',
  partition: '#b9b8b0',
  partitionCap: '#e4e2da',
  desk: '#b26f3a',
  deskDrawer: '#9a5c2e',
  monitor: '#24272d',
  keyboard: '#3a3d44',
  chair: '#34507f',
  chairBase: '#23262c',
  sofa: '#4a6a8f',
  sofaBack: '#3f5d80',
  paper: '#f4f1e6',
  screenOff: '#1b1e23',
  terminalGreen: '#7CF08A',
  terminalBg: '#0c120d',
}
const MONO = `'Courier New', ui-monospace, monospace`

/** Pele e cabelo de cada pessoa (o robô continua robô). */
const LOOKS: Partial<Record<AgentId, { skin: string; hair: string; headset?: boolean }>> = {
  leitora: { skin: '#f1c27d', hair: '#5a3825' },
  carteiro: { skin: '#8d5524', hair: '#1b1b1b' },
  validador: { skin: '#e0ac69', hair: '#3b2a1a' },
  triagem: { skin: '#c68642', hair: '#2b1a10' },
  assistente: { skin: '#f5c9b3', hair: '#9c5a1f', headset: true },
  seguranca: { skin: '#a26a42', hair: '#111111' },
}

/** Face da frente (lado y + d) de uma caixa, para desenhar coisas na parede. */
function frontFace(x: number, y: number, z: number, w: number, h: number) {
  return points([project(x, y, z), project(x + w, y, z), project(x + w, y, z + h), project(x, y, z + h)])
}

/** Face do lado direito (x fixo), para desenhar na parede da esquerda. */
function sideFace(x: number, y: number, z: number, d: number, h: number) {
  return points([project(x, y, z), project(x, y + d, z), project(x, y + d, z + h), project(x, y, z + h)])
}

function staticScene(): { floor: string; furniture: Drawable[] } {
  let floor = ''
  for (let x = 0; x < WIDTH; x += 1) {
    for (let y = 0; y < DEPTH; y += 1) {
      const color = (x + y) % 2 ? PALETTE.carpetA : PALETTE.carpetB
      floor += `<polygon points="${points([project(x, y), project(x + 1, y), project(x + 1, y + 1), project(x, y + 1)])}" fill="${color}" stroke="${PALETTE.carpetLine}" stroke-width=".5"/>`
    }
  }
  floor += `<polygon points="${points([project(0, DEPTH), project(WIDTH, DEPTH), project(WIDTH, DEPTH, -0.35), project(0, DEPTH, -0.35)])}" fill="#1f2335"/>`
  floor += `<polygon points="${points([project(WIDTH, 0), project(WIDTH, DEPTH), project(WIDTH, DEPTH, -0.35), project(WIDTH, 0, -0.35)])}" fill="#171a28"/>`

  // Paredes do fundo, altas e claras, com rodapé, janelas e um relógio.
  floor += box(0, -0.15, 0, WIDTH, 0.15, 1.7, PALETTE.backWall)
  floor += box(-0.15, -0.15, 0, 0.15, DEPTH + 0.15, 1.7, PALETTE.backWall)
  floor += `<polygon points="${frontFace(0, 0, 0, WIDTH, 0.12)}" fill="${PALETTE.wallTrim}"/>`
  floor += `<polygon points="${sideFace(0, 0, 0, DEPTH, 0.12)}" fill="${PALETTE.wallTrim}"/>`
  for (const wx of [1.2, 7.2, 13.2, 19.2]) {
    floor += `<polygon points="${frontFace(wx, 0, 0.75, 2.6, 0.75)}" fill="#3c4a5c"/>`
    floor += `<polygon points="${frontFace(wx + 0.08, 0, 0.8, 2.44, 0.65)}" fill="#7fa7c9"/>`
    floor += `<polygon points="${frontFace(wx + 1.27, 0, 0.8, 0.06, 0.65)}" fill="#3c4a5c"/>`
    floor += `<polygon points="${frontFace(wx + 0.08, 0, 1.12, 2.44, 0.04)}" fill="#3c4a5c"/>`
  }
  floor += `<polygon points="${sideFace(0, 1.4, 0.75, 2.6, 0.75)}" fill="#3c4a5c"/><polygon points="${sideFace(0, 1.48, 0.8, 2.44, 0.65)}" fill="#7fa7c9"/>`
  const [clockX, clockY] = project(5.2, 0, 1.3)
  floor += `<circle cx="${clockX.toFixed(1)}" cy="${clockY.toFixed(1)}" r="9" fill="#f4f1e6" stroke="#2b2b2b" stroke-width="2.5"/>`
  floor += `<path d="M${clockX.toFixed(1)} ${clockY.toFixed(1)}v-6M${clockX.toFixed(1)} ${clockY.toFixed(1)}h4" stroke="#2b2b2b" stroke-width="1.6"/>`

  const furniture: Drawable[] = []
  const add = (depth: number, svg: string) => furniture.push({ depth, svg })
  // Divisórias das baias: cinza, com um filete claro em cima e papéis presos.
  const partition = (x: number, y: number, w: number, d: number, h = 0.85) =>
    add(x + y + w + d, box(x, y, 0, w, d, h, PALETTE.partition) + box(x, y, h, w, d, 0.05, PALETTE.partitionCap))

  partition(6, 0, 0.12, 6)
  partition(12, 0, 0.12, 6)
  partition(18, 0, 0.12, 6)
  // Divisória entre as baias e a copa, com uma passagem por baia.
  partition(0, 6, 2.6, 0.12)
  partition(3.9, 6, 4.45, 0.12)
  partition(9.65, 6, 4.45, 0.12)
  partition(15.4, 6, 4.7, 0.12)
  partition(21.4, 6, 2.6, 0.12)
  // Papéis presos nas divisórias.
  for (const [px, py] of [[1, 6.12], [5, 6.12], [11.2, 6.12], [16.6, 6.12], [22.4, 6.12]] as Point[]) {
    add(px + py + 0.5, box(px, py, 0.4, 0.3, 0.01, 0.32, PALETTE.paper) + box(px + 0.05, py, 0.62, 0.2, 0.012, 0.03, '#9a9a9a'))
  }

  const plant = (x: number, y: number) =>
    add(x + y + 0.6, box(x, y, 0, 0.4, 0.4, 0.35, '#6b6a66') + box(x + 0.05, y + 0.05, 0.35, 0.3, 0.3, 0.45, '#3B6D11') + box(x + 0.1, y + 0.1, 0.8, 0.2, 0.2, 0.25, '#639922'))
  plant(5.3, 0.4)
  plant(11.3, 0.4)
  plant(17.3, 0.4)
  plant(23.3, 0.4)
  plant(0.4, 10.3)
  plant(17.3, 10.3)
  plant(23.4, 7.6)

  // Arquivos de aço no fundo das baias.
  for (const fx of [0.4, 12.5]) add(fx + 0.4 + 1, box(fx, 0.3, 0, 0.6, 0.5, 0.9, '#9fa3a8') + box(fx + 0.05, 0.8, 0.3, 0.5, 0.01, 0.05, '#5d6166') + box(fx + 0.05, 0.8, 0.6, 0.5, 0.01, 0.05, '#5d6166'))

  // Canto da triagem de falhas: divisória baixa e quadro de avisos.
  add(17 + 6.12 + 0.12 + 2.2, box(17, 6.12, 0, 0.12, 2.2, 0.5, PALETTE.partition))
  add(22.2 + 6.2 + 1.4, box(22.2, 6.2, 0, 1.4, 0.08, 0.9, '#d3d1c7') + box(22.35, 6.28, 0.35, 0.3, 0.01, 0.25, '#E24B4A') + box(22.8, 6.28, 0.45, 0.3, 0.01, 0.25, '#EF9F27') + box(23.2, 6.28, 0.3, 0.25, 0.01, 0.25, '#97C459'))
  const armchair = (x: number, y: number) => add(x + y + 1.6, box(x, y, 0, 0.9, 0.8, 0.3, PALETTE.sofa) + box(x, y + 0.6, 0.3, 0.9, 0.2, 0.35, PALETTE.sofaBack))
  armchair(12.6, 9.3)
  armchair(15.2, 9.9)
  armchair(18.2, 9.9)
  // Atendimento: balãozinho de conversa na divisória. Segurança: escudo.
  add(14.2 + 6.2 + 1.2, box(14.2, 6.2, 0.4, 0.9, 0.06, 0.5, '#F1EFE8') + box(14.35, 6.24, 0.25, 0.2, 0.04, 0.18, '#F1EFE8'))
  add(17 + 8.6 + 0.6, box(17.13, 8.75, 0.35, 0.04, 0.35, 0.4, '#5F5E5A') + box(17.15, 8.83, 0.45, 0.03, 0.19, 0.22, '#97C459'))

  // Mesas vazias, para a baia não ficar só com uma mesa.
  for (const x of [3.6, 9.6, 15.6, 21.6]) add(x + 2 + 1.2, emptyDesk(x, 2))

  // Copa: sofás, mesinha, cafeteira e bebedouro.
  const sofa = (x: number, y: number) => add(x + y + 2, box(x, y, 0, 2.2, 0.8, 0.3, PALETTE.sofa) + box(x, y + 0.6, 0.3, 2.2, 0.22, 0.35, PALETTE.sofaBack))
  sofa(4, 9.3)
  sofa(9.6, 9.3)
  add(13.4, box(6.8, 8.1, 0, 1.4, 0.9, 0.25, PALETTE.desk))
  add(8.4, box(0.5, 7.2, 0, 0.7, 0.6, 0.9, '#444441') + box(0.6, 7.3, 0.9, 0.5, 0.4, 0.15, '#E24B4A'))
  add(0.5 + 9 + 0.8, box(0.5, 9, 0, 0.45, 0.45, 0.8, '#e8e6df') + box(0.55, 9.05, 0.8, 0.35, 0.35, 0.4, '#8fc3e8'))

  return { floor, furniture }
}

/** Mesa de madeira com gaveteiro, monitor e teclado. */
function deskBase(x: number, y: number) {
  return (
    box(x, y, 0.36, 1.6, 0.8, 0.06, PALETTE.desk) +
    box(x + 1.15, y + 0.05, 0, 0.4, 0.7, 0.36, PALETTE.deskDrawer) +
    box(x + 1.18, y + 0.76, 0.22, 0.34, 0.005, 0.03, '#e0c9a6') +
    box(x + 0.05, y + 0.05, 0, 0.06, 0.7, 0.36, PALETTE.deskDrawer)
  )
}

function monitor(x: number, y: number) {
  return box(x + 0.62, y + 0.15, 0.42, 0.16, 0.12, 0.08, PALETTE.monitor) + box(x + 0.45, y + 0.12, 0.5, 0.5, 0.16, 0.4, PALETTE.monitor)
}

function officeChair(x: number, y: number) {
  return (
    box(x + 0.7, y + 1.2, 0, 0.1, 0.1, 0.22, PALETTE.chairBase) +
    box(x + 0.5, y + 1.0, 0.22, 0.5, 0.45, 0.08, PALETTE.chair) +
    box(x + 0.5, y + 1.38, 0.3, 0.5, 0.08, 0.48, PALETTE.chair)
  )
}

function emptyDesk(x: number, y: number) {
  return deskBase(x, y) + monitor(x, y) + `<polygon points="${frontFace(x + 0.5, y + 0.28, 0.54, 0.4, 0.3)}" fill="${PALETTE.screenOff}"/>` + officeChair(x, y)
}

function agentDesk(id: AgentId, screenOn: boolean, time: number, papers: number) {
  const [x, y] = AGENTS[id].desk
  const color = AGENTS[id].color
  let svg = deskBase(x, y) + monitor(x, y)
  const glow = screenOn ? (0.75 + 0.2 * Math.sin(time * 5 + x)).toFixed(2) : '1'
  svg += `<polygon points="${frontFace(x + 0.5, y + 0.28, 0.54, 0.4, 0.3)}" fill="${screenOn ? color : PALETTE.screenOff}" opacity="${glow}"/>`
  if (screenOn) {
    // Linhas "de código" piscando na tela.
    for (let line = 0; line < 3; line += 1) {
      const width = 0.12 + ((Math.sin(time * 3 + line * 2 + x) + 1) / 2) * 0.2
      svg += `<polygon points="${frontFace(x + 0.55, y + 0.28, 0.76 - line * 0.07, width, 0.025)}" fill="#ffffff" opacity=".65"/>`
    }
  }
  svg += box(x + 0.35, y + 0.5, 0.42, 0.55, 0.16, 0.025, PALETTE.keyboard)
  for (let index = 0; index < Math.min(papers, 5); index += 1) {
    svg += box(x + 1.15, y + 0.15, 0.42 + index * 0.05, 0.32, 0.4, 0.04, PALETTE.paper)
  }
  return svg
}

function chair(id: AgentId) {
  const [x, y] = AGENTS[id].desk
  return officeChair(x, y)
}

function character(sim: AgentSim, target: AgentTarget, time: number) {
  const info = AGENTS[sim.id]
  const look = LOOKS[sim.id] ?? { skin: '#f1c27d', hair: '#3b2a1a' }
  const [x, y] = sim.pos
  const walking = sim.path.length > 0 && sim.waiting <= 0
  const seated = !walking && (distance(sim.pos, seatOf(sim.id)) < 0.05 || distance(sim.pos, info.sofa) < 0.05)
  const typing = seated && target.mood === 'working' && distance(sim.pos, seatOf(sim.id)) < 0.05
  const bob = walking ? Math.abs(Math.sin(time * 12)) * 0.06 : 0
  const z = seated ? 0.22 : 0
  const fade = target.mood === 'off' ? 0.45 : 1
  const bx = x - 0.22
  const by = y - 0.22
  const arm = typing ? Math.sin(time * 16) * 0.04 : 0
  let svg = ''

  // Calça escura e sapatos.
  if (!seated) {
    const step = walking ? Math.sin(time * 12) * 0.05 : 0
    svg += box(bx + 0.06, by + 0.1 + step, bob, 0.15, 0.16, 0.3, '#2b2f3a', fade) + box(bx + 0.24, by + 0.1 - step, bob, 0.15, 0.16, 0.3, '#2b2f3a', fade)
  } else {
    svg += box(bx + 0.04, by - 0.05, z + 0.24, 0.36, 0.42, 0.08, '#2b2f3a', fade)
  }
  // Camisa na cor do agente, com gola clara.
  svg += box(bx, by, z + 0.3 + bob, 0.44, 0.36, 0.42, info.color, fade)
  svg += box(bx + 0.14, by + 0.33, z + 0.62 + bob, 0.16, 0.04, 0.1, '#f4f1e6', fade)
  svg += box(bx - 0.1, by + 0.1, z + 0.38 + bob + arm, 0.1, 0.16, 0.3, shade(info.color, 0.8), fade)
  svg += box(bx + 0.44, by + 0.1, z + 0.38 + bob - arm, 0.1, 0.16, 0.3, shade(info.color, 0.8), fade)
  svg += box(bx - 0.1, by + 0.12, z + 0.32 + bob + arm, 0.1, 0.12, 0.07, look.skin, fade)
  svg += box(bx + 0.44, by + 0.12, z + 0.32 + bob - arm, 0.1, 0.12, 0.07, look.skin, fade)

  if (info.robot) {
    svg += box(bx + 0.04, by + 0.02, z + 0.72 + bob, 0.36, 0.32, 0.32, '#9FE1CB', fade)
    svg += box(bx + 0.1, by + 0.33, z + 0.84 + bob, 0.24, 0.01, 0.08, '#1d3b33', fade)
    const light = target.mood === 'error' ? '#E24B4A' : target.mood === 'working' ? '#97C459' : '#888780'
    svg += box(bx + 0.19, by + 0.15, z + 1.04 + bob, 0.06, 0.06, 0.16, light, fade)
  } else {
    svg += box(bx + 0.06, by + 0.04, z + 0.72 + bob, 0.32, 0.28, 0.3, look.skin, fade)
    // Olhinhos de pixel.
    svg += box(bx + 0.12, by + 0.32, z + 0.86 + bob, 0.05, 0.005, 0.05, '#1b1b1b', fade)
    svg += box(bx + 0.26, by + 0.32, z + 0.86 + bob, 0.05, 0.005, 0.05, '#1b1b1b', fade)
    svg += box(bx + 0.04, by + 0.02, z + 0.98 + bob, 0.36, 0.32, 0.1, look.hair, fade)
    svg += box(bx + 0.04, by + 0.02, z + 0.8 + bob, 0.36, 0.08, 0.2, look.hair, fade)
    if (look.headset) {
      svg += box(bx + 0.02, by + 0.12, z + 1.06 + bob, 0.4, 0.06, 0.04, '#2b2b2b', fade)
      svg += box(bx + 0.38, by + 0.12, z + 0.8 + bob, 0.06, 0.1, 0.14, '#2b2b2b', fade)
    }
  }

  if (sim.carrying) {
    svg += box(bx + 0.08, by + 0.38, z + 0.45 + bob, 0.3, 0.04, 0.36, '#FFFFFF')
  }

  if (sim.cup) {
    // Xícara na mão, com o café por cima e um fiozinho de vapor.
    const cz = z + 0.52 + bob
    svg += box(bx + 0.5, by + 0.14, cz, 0.13, 0.13, 0.15, '#F1EFE8', fade)
    svg += box(bx + 0.52, by + 0.16, cz + 0.15, 0.09, 0.09, 0.005, '#4a2f1d', fade)
    if (!walking) {
      const [sx, sy] = project(bx + 0.56, by + 0.2, cz + 0.2)
      const drift = Math.sin(time * 2.2) * 2
      const steam = (0.35 + 0.25 * Math.sin(time * 3)).toFixed(2)
      svg += `<path d="M${sx.toFixed(1)} ${sy.toFixed(1)} q${(3 + drift).toFixed(1)} -4 0 -8 q${(-3 - drift).toFixed(1)} -4 0 -8" fill="none" stroke="#D3D1C7" stroke-width="1.2" stroke-linecap="round" opacity="${steam}"/>`
    }
  }

  return svg
}

const TAG_HEIGHT = 32
const TAG_GAP = 4
/** Largura de um caractere da fonte monoespaçada da etiqueta. */
const CHAR = 6.05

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
        const overlapX = item.box.left < other.left + other.width + TAG_GAP && other.left < item.box.left + item.box.width + TAG_GAP
        const overlapY = item.box.top < other.top + TAG_HEIGHT + TAG_GAP && other.top < item.box.top + TAG_HEIGHT + TAG_GAP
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

const MOOD_LABEL: Record<Mood, string> = {
  working: 'TRABALHANDO',
  idle: 'NA COPA',
  off: 'DESLIGADO',
  error: 'COM PROBLEMA',
}

function tagText(sim: AgentSim, target: AgentTarget) {
  const line = sim.carrying ? 'levando um documento' : target.flash ?? (sim.onBreak ? '' : target.task)
  return line.length > 38 ? `${line.slice(0, 37)}…` : line
}

function tagTitle(sim: AgentSim, target: AgentTarget) {
  return `${AGENTS[sim.id].name.toUpperCase()}: ${sim.onBreak ? 'NO CAFÉ' : MOOD_LABEL[target.mood]}`
}

function tagBox(sim: AgentSim, target: AgentTarget): TagBox {
  const [sx, sy] = project(sim.pos[0], sim.pos[1], 1.8)
  const sub = tagText(sim, target)
  const width = Math.max(tagTitle(sim, target).length * CHAR + 16, (sub.length + 2) * CHAR * 0.9 + 16)
  const left = Math.min(Math.max(sx - width / 2, 4), VIEW_WIDTH - width - 4)
  return { left, top: sy - 38, width, anchorX: sx, anchorY: sy }
}

/** Etiqueta de terminal (verde no preto), como um "ESTADO:" de tela antiga. */
function tag(sim: AgentSim, target: AgentTarget, box: TagBox) {
  const sub = tagText(sim, target)
  const green = target.mood === 'error' ? '#ff6b6b' : target.mood === 'working' ? PALETTE.terminalGreen : '#a9b3a9'
  const title = tagTitle(sim, target)
  const pointer = `<polygon points="${(box.anchorX - 5).toFixed(1)},${(box.top + TAG_HEIGHT).toFixed(1)} ${(box.anchorX + 5).toFixed(1)},${(box.top + TAG_HEIGHT).toFixed(1)} ${box.anchorX.toFixed(1)},${(box.top + TAG_HEIGHT + 6).toFixed(1)}" fill="${PALETTE.terminalBg}" stroke="${green}"/>`
  // Etiqueta que subiu ganha uma linha até a cabeça do agente.
  const leader =
    box.top < box.anchorY - 38 - 1
      ? `<line x1="${box.anchorX.toFixed(1)}" y1="${(box.top + TAG_HEIGHT).toFixed(1)}" x2="${box.anchorX.toFixed(1)}" y2="${(box.anchorY - 2).toFixed(1)}" stroke="${green}" stroke-width="1" stroke-dasharray="2 2"/>`
      : pointer
  const height = sub ? TAG_HEIGHT : 18
  const top = sub ? box.top : box.top + TAG_HEIGHT - 18

  return (
    leader +
    `<g transform="translate(${box.left.toFixed(1)} ${top.toFixed(1)})" font-family="${MONO}" font-weight="700">` +
    `<rect width="${box.width.toFixed(1)}" height="${height}" fill="${PALETTE.terminalBg}" stroke="${green}" stroke-width="1.5"/>` +
    `<text x="${(box.width / 2).toFixed(1)}" y="13" text-anchor="middle" font-size="10" fill="${green}">${escapeXml(title)}</text>` +
    (sub
      ? `<text x="${(box.width / 2).toFixed(1)}" y="26" text-anchor="middle" font-size="9" fill="${green}" opacity=".85">(${escapeXml(sub.toUpperCase())})</text>`
      : '') +
    `</g>`
  )
}

function roomLabels() {
  return ROOMS.map(([name, x, y]) => {
    const [sx, sy] = project(x, y, 0.95)
    const width = name.length * 7 + 18
    return `<g transform="translate(${sx.toFixed(1)} ${sy.toFixed(1)})" font-family="${MONO}" font-weight="700"><rect x="${(-width / 2).toFixed(1)}" y="-10" width="${width.toFixed(1)}" height="18" fill="#1b1f2b" stroke="#5b6478"/><text text-anchor="middle" y="3" font-size="10.5" fill="#dfe6f2" letter-spacing="1">${name}</text></g>`
  }).join('')
}

/** Janela com título, como as do Windows antigo. */
function retroWindow(x: number, y: number, width: number, height: number, title: string, body: string) {
  return (
    `<g transform="translate(${x} ${y})" font-family="${MONO}" font-weight="700">` +
    `<rect width="${width}" height="${height}" fill="#1a1f27" stroke="#5b6478" stroke-width="2"/>` +
    `<rect x="2" y="2" width="${width - 4}" height="16" fill="#3a4252"/>` +
    `<text x="8" y="14" font-size="10" fill="#dfe6f2">${escapeXml(title)}</text>` +
    `<rect x="${width - 50}" y="5" width="11" height="10" fill="#9aa3b2"/><rect x="${width - 36}" y="5" width="11" height="10" fill="#9aa3b2"/><rect x="${width - 22}" y="5" width="11" height="10" fill="#d9534f"/>` +
    `<rect x="4" y="20" width="${width - 8}" height="${height - 24}" fill="${PALETTE.terminalBg}"/>` +
    body +
    `</g>`
  )
}

const SHORT_NAMES: Record<AgentId, string> = {
  leitora: 'Leitora',
  robo: 'Robô',
  carteiro: 'E-mails',
  validador: 'Renda',
  triagem: 'Triagem',
  assistente: 'Assistente',
  seguranca: 'Segurança',
}

/** Terminal com o que cada agente está fazendo agora. */
function terminal(targets: Record<AgentId, AgentTarget>, time: number) {
  const lines = (Object.keys(AGENTS) as AgentId[]).map((id, index) => {
    const target = targets[id]
    const text = target.mood === 'working' ? target.flash ?? target.task : target.mood === 'error' ? `problema: ${target.task}` : target.mood === 'off' ? 'desligado' : 'aguardando...'
    const shown = text.length > 34 ? `${text.slice(0, 33)}…` : text
    const color = target.mood === 'error' ? '#ff6b6b' : '#f2e27a'
    return (
      `<text x="10" y="${36 + index * 13}" font-size="9.5"><tspan fill="${color}">${escapeXml(SHORT_NAMES[id])}:</tspan>` +
      `<tspan fill="#e9efe9"> ${escapeXml(shown)}</tspan></text>`
    )
  })
  const cursor = Math.floor(time * 2) % 2 ? `<rect x="10" y="${30 + 7 * 13}" width="6" height="9" fill="${PALETTE.terminalGreen}"/>` : ''
  return retroWindow(VIEW_WIDTH - 298, 8, 290, 132, 'agentes.log', lines.join('') + cursor)
}

/** Histórico de quantos agentes estão trabalhando, para o gráfico do painel. */
const activity: number[] = []
let lastSample = -1

function controlPanel(targets: Record<AgentId, AgentTarget>, time: number) {
  const ids = Object.keys(AGENTS) as AgentId[]
  const working = ids.filter((id) => targets[id].mood === 'working').length
  if (time - lastSample > 2 || lastSample < 0) {
    lastSample = time
    activity.push(working)
    if (activity.length > 40) activity.shift()
  }
  const chartW = 214
  const chartH = 66
  const path = activity
    .map((value, index) => {
      const px = 14 + (index / 39) * chartW
      const py = 30 + chartH - (value / ids.length) * (chartH - 4)
      return `${index === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)}`
    })
    .join(' ')
  const level = working === 0 ? 'PARADO' : working <= 2 ? 'BAIXA' : working <= 4 ? 'MÉDIA' : 'ALTA'
  const body =
    `<line x1="14" y1="30" x2="14" y2="${30 + chartH}" stroke="#5b6478"/><line x1="14" y1="${30 + chartH}" x2="${14 + chartW}" y2="${30 + chartH}" stroke="#5b6478"/>` +
    (path ? `<path d="${path}" fill="none" stroke="${PALETTE.terminalGreen}" stroke-width="2"/>` : '') +
    `<text x="10" y="${30 + chartH + 18}" font-size="9.5" fill="#e9efe9">ATIVIDADE ATUAL: <tspan fill="${PALETTE.terminalGreen}">${level} (${working}/${ids.length})</tspan></text>`
  return retroWindow(8, VIEW_HEIGHT - 132, 250, 124, 'PAINEL DE CONTROLE', body)
}

let cached: ReturnType<typeof staticScene> | null = null

/** SVG completo do escritório neste instante. */
export function renderOffice(
  sims: Record<AgentId, AgentSim>,
  targets: Record<AgentId, AgentTarget>,
  papers: Record<AgentId, number>,
  time: number,
) {
  cached ??= staticScene()
  const items: Drawable[] = [...cached.furniture]

  for (const id of Object.keys(AGENTS) as AgentId[]) {
    const sim = sims[id]
    const seated = sim.path.length === 0 && distance(sim.pos, seatOf(id)) < 0.05
    const [x, y] = AGENTS[id].desk
    items.push({ depth: x + y + 1.2, svg: agentDesk(id, seated && targets[id].mood === 'working', time, papers[id]) })
    items.push({ depth: x + y + 2.1, svg: chair(id) })
    items.push({ depth: sim.pos[0] + sim.pos[1] + 0.3, svg: character(sim, targets[id], time) })
  }

  items.sort((a, b) => a.depth - b.depth)
  const ids = Object.keys(AGENTS) as AgentId[]
  const boxes = layoutTags(ids.map((id) => tagBox(sims[id], targets[id])))
  const tags = ids.map((id, index) => tag(sims[id], targets[id], boxes[index])).join('')

  return (
    `<rect x="-400" y="-400" width="${VIEW_WIDTH + 800}" height="${VIEW_HEIGHT + 800}" fill="#2a2f45"/>` +
    `<g shape-rendering="crispEdges">${cached.floor}${items.map((item) => item.svg).join('')}</g>` +
    roomLabels() +
    terminal(targets, time) +
    controlPanel(targets, time) +
    tags
  )
}
