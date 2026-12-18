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

function staticScene(): { floor: string; furniture: Drawable[] } {
  let floor = ''
  for (let x = 0; x < WIDTH; x += 1) {
    for (let y = 0; y < DEPTH; y += 1) {
      const color = (x * 3 + y * 7) % 5 < 2 ? '#5a3a24' : (x + y) % 2 ? '#6b4429' : '#634027'
      floor += `<polygon points="${points([project(x, y), project(x + 1, y), project(x + 1, y + 1), project(x, y + 1)])}" fill="${color}" stroke="#4a2f1d" stroke-width=".6"/>`
    }
  }
  floor += `<polygon points="${points([project(0, DEPTH), project(WIDTH, DEPTH), project(WIDTH, DEPTH, -0.35), project(0, DEPTH, -0.35)])}" fill="#3a2516"/>`
  floor += `<polygon points="${points([project(WIDTH, 0), project(WIDTH, DEPTH), project(WIDTH, DEPTH, -0.35), project(WIDTH, 0, -0.35)])}" fill="#2c1c11"/>`

  const furniture: Drawable[] = []
  const add = (depth: number, svg: string) => furniture.push({ depth, svg })
  const wall = (x: number, y: number, w: number, d: number) => add(x + y + w + d, box(x, y, 0, w, d, 0.55, '#3d3d42'))

  wall(0, 0, WIDTH, 0.15)
  wall(0, 0, 0.15, DEPTH)
  wall(6, 0, 0.12, 6)
  wall(12, 0, 0.12, 6)
  wall(18, 0, 0.12, 6)
  // Parede entre as salas e a copa, com uma porta por sala.
  wall(0, 6, 2.6, 0.12)
  wall(3.9, 6, 4.45, 0.12)
  wall(9.65, 6, 4.45, 0.12)
  wall(15.4, 6, 4.7, 0.12)
  wall(21.4, 6, 2.6, 0.12)

  const plant = (x: number, y: number) =>
    add(x + y + 0.6, box(x, y, 0, 0.4, 0.4, 0.35, '#5f5e5a') + box(x + 0.05, y + 0.05, 0.35, 0.3, 0.3, 0.45, '#3B6D11') + box(x + 0.1, y + 0.1, 0.8, 0.2, 0.2, 0.25, '#639922'))
  plant(5.3, 0.4)
  plant(11.3, 0.4)
  plant(17.3, 0.4)
  plant(23.3, 0.4)
  plant(0.4, 10.3)
  plant(17.3, 10.3)
  // Canto da segurança: o vaso fica atrás da mesa, sem tapar a cadeira.
  plant(23.4, 7.6)

  // Canto da triagem de falhas: divisória baixa, quadro de avisos e poltrona na copa.
  add(17 + 6.12 + 0.12 + 2.2, box(17, 6.12, 0, 0.12, 2.2, 0.35, '#3d3d42'))
  add(22.2 + 6.2 + 1.4, box(22.2, 6.2, 0, 1.4, 0.08, 0.9, '#d3d1c7') + box(22.35, 6.28, 0.35, 0.3, 0.01, 0.25, '#E24B4A') + box(22.8, 6.28, 0.45, 0.3, 0.01, 0.25, '#EF9F27') + box(23.2, 6.28, 0.3, 0.25, 0.01, 0.25, '#97C459'))
  add(12.6 + 9.3 + 1.6, box(12.6, 9.3, 0, 0.9, 0.8, 0.3, '#8a3b2a') + box(12.6, 9.9, 0.3, 0.9, 0.2, 0.35, '#9c4632'))
  // Atendimento do assistente virtual: poltrona e um balãozinho de conversa na parede.
  add(15.2 + 9.9 + 1.6, box(15.2, 9.9, 0, 0.9, 0.8, 0.3, '#8a3b2a') + box(15.2, 10.5, 0.3, 0.9, 0.2, 0.35, '#9c4632'))
  add(14.2 + 6.2 + 1.2, box(14.2, 6.2, 0.4, 0.9, 0.06, 0.5, '#F1EFE8') + box(14.35, 6.24, 0.25, 0.2, 0.04, 0.18, '#F1EFE8'))

  // Canto do agente de segurança: poltrona na copa e um escudo na divisória.
  add(18.2 + 9.9 + 1.6, box(18.2, 9.9, 0, 0.9, 0.8, 0.3, '#8a3b2a') + box(18.2, 10.5, 0.3, 0.9, 0.2, 0.35, '#9c4632'))
  add(17 + 8.6 + 0.6, box(17.13, 8.75, 0.35, 0.04, 0.35, 0.4, '#5F5E5A') + box(17.15, 8.83, 0.45, 0.03, 0.19, 0.22, '#97C459'))

  // Mesas vazias, para a sala não ficar só com uma mesa.
  for (const x of [3.6, 9.6, 15.6, 21.6]) add(x + 2 + 1.2, emptyDesk(x, 2))

  // Copa: sofás, mesinha e cafeteira.
  const sofa = (x: number, y: number) => add(x + y + 2, box(x, y, 0, 2.2, 0.8, 0.3, '#8a3b2a') + box(x, y + 0.6, 0.3, 2.2, 0.22, 0.35, '#9c4632'))
  sofa(4, 9.3)
  sofa(9.6, 9.3)
  add(13.4, box(6.8, 8.1, 0, 1.4, 0.9, 0.25, '#5a3a24'))
  add(8.4, box(0.5, 7.2, 0, 0.7, 0.6, 0.9, '#444441') + box(0.6, 7.3, 0.9, 0.5, 0.4, 0.15, '#E24B4A'))

  return { floor, furniture }
}

function emptyDesk(x: number, y: number) {
  return (
    box(x, y, 0, 1.6, 0.8, 0.42, '#7a5230') +
    box(x + 0.55, y + 0.1, 0.42, 0.5, 0.12, 0.38, '#1d1d1f') +
    box(x + 0.55, y + 1.05, 0, 0.5, 0.45, 0.28, '#26262b') +
    box(x + 0.55, y + 1.42, 0.28, 0.5, 0.08, 0.45, '#26262b')
  )
}

function agentDesk(id: AgentId, screenOn: boolean, time: number, papers: number) {
  const [x, y] = AGENTS[id].desk
  const color = AGENTS[id].color
  let svg = box(x, y, 0, 1.6, 0.8, 0.42, '#7a5230')
  svg += box(x + 0.55, y + 0.1, 0.42, 0.5, 0.12, 0.38, '#1d1d1f')
  const glow = screenOn ? (0.6 + 0.3 * Math.sin(time * 5 + x)).toFixed(2) : '1'
  svg += `<polygon points="${points([project(x + 0.6, y + 0.22, 0.47), project(x + 1, y + 0.22, 0.47), project(x + 1, y + 0.22, 0.76), project(x + 0.6, y + 0.22, 0.76)])}" fill="${screenOn ? color : '#2a2a2e'}" opacity="${glow}"/>`
  svg += box(x + 0.3, y + 0.45, 0.42, 0.5, 0.18, 0.03, '#d3d1c7')
  for (let index = 0; index < Math.min(papers, 5); index += 1) {
    svg += box(x + 1.15, y + 0.3, 0.42 + index * 0.05, 0.32, 0.4, 0.04, '#F1EFE8')
  }
  return svg
}

function chair(id: AgentId) {
  const [x, y] = AGENTS[id].desk
  return box(x + 0.55, y + 1.05, 0, 0.5, 0.45, 0.28, '#26262b') + box(x + 0.55, y + 1.42, 0.28, 0.5, 0.08, 0.45, '#26262b')
}

function character(sim: AgentSim, target: AgentTarget, time: number) {
  const info = AGENTS[sim.id]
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

  if (!seated) {
    svg += box(bx + 0.04, by + 0.1, bob, 0.16, 0.16, 0.3, '#2C2C2A', fade) + box(bx + 0.26, by + 0.1, bob, 0.16, 0.16, 0.3, '#2C2C2A', fade)
  }
  svg += box(bx, by, z + 0.3 + bob, 0.44, 0.36, 0.42, info.color, fade)
  svg += box(bx - 0.1, by + 0.1, z + 0.38 + bob + arm, 0.1, 0.16, 0.3, shade(info.color, 0.8), fade)
  svg += box(bx + 0.44, by + 0.1, z + 0.38 + bob - arm, 0.1, 0.16, 0.3, shade(info.color, 0.8), fade)

  if (info.robot) {
    svg += box(bx + 0.04, by + 0.02, z + 0.72 + bob, 0.36, 0.32, 0.32, '#9FE1CB', fade)
    const light = target.mood === 'error' ? '#E24B4A' : target.mood === 'working' ? '#97C459' : '#888780'
    svg += box(bx + 0.19, by + 0.15, z + 1.04 + bob, 0.06, 0.06, 0.16, light, fade)
  } else {
    svg += box(bx + 0.06, by + 0.04, z + 0.72 + bob, 0.32, 0.28, 0.3, '#F5C4B3', fade)
    svg += box(bx + 0.04, by + 0.02, z + 0.98 + bob, 0.36, 0.32, 0.1, shade(info.color, 0.5), fade)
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

function tagText(sim: AgentSim, target: AgentTarget) {
  const line = sim.carrying ? 'levando um documento' : target.flash ?? (sim.onBreak ? '' : target.task)
  return line.length > 38 ? `${line.slice(0, 37)}…` : line
}

function tagBox(sim: AgentSim, target: AgentTarget): TagBox {
  const info = AGENTS[sim.id]
  const [sx, sy] = project(sim.pos[0], sim.pos[1], 1.8)
  const width = Math.max(info.name.length * 6.6 + 32, tagText(sim, target).length * 5.5 + 20)
  const left = Math.min(Math.max(sx - width / 2, 4), VIEW_WIDTH - width - 4)
  return { left, top: sy - 34, width, anchorX: sx, anchorY: sy }
}

function tag(sim: AgentSim, target: AgentTarget, box: TagBox) {
  const info = AGENTS[sim.id]
  const sub = tagText(sim, target)
  const border = target.mood === 'error' ? '#E24B4A' : target.mood === 'working' ? '#97C459' : '#5F5E5A'
  const dot = target.mood === 'error' ? '#E24B4A' : target.mood === 'working' ? '#97C459' : '#888780'
  // Etiqueta que subiu ganha uma linha até a cabeça do agente.
  const leader =
    box.top < box.anchorY - 34 - 1
      ? `<line x1="${box.anchorX.toFixed(1)}" y1="${(box.top + TAG_HEIGHT).toFixed(1)}" x2="${box.anchorX.toFixed(1)}" y2="${(box.anchorY - 2).toFixed(1)}" stroke="${border}" stroke-width="1" stroke-dasharray="2 2"/>`
      : ''

  // Na roda de café, entre uma fala e outra: só o nome (a etiqueta mostra apenas a conversa).
  if (!sub) {
    return (
      leader +
      `<g transform="translate(${box.left.toFixed(1)} ${(box.top + 12).toFixed(1)})">` +
      `<rect width="${box.width.toFixed(1)}" height="20" rx="8" fill="#232326" stroke="${border}"/>` +
      `<circle cx="12" cy="10" r="4" fill="${dot}"/>` +
      `<text x="21" y="14" font-size="11" font-weight="600" fill="#F1EFE8">${escapeXml(info.name)}</text>` +
      `</g>`
    )
  }

  return (
    leader +
    `<g transform="translate(${box.left.toFixed(1)} ${box.top.toFixed(1)})">` +
    `<rect width="${box.width.toFixed(1)}" height="${TAG_HEIGHT}" rx="8" fill="#232326" stroke="${border}"/>` +
    `<circle cx="12" cy="11" r="4" fill="${dot}"/>` +
    `<text x="21" y="15" font-size="11" font-weight="600" fill="#F1EFE8">${escapeXml(info.name)}</text>` +
    `<text x="9" y="26.5" font-size="9.5" fill="${target.mood === 'error' ? '#F7C1C1' : '#B4B2A9'}">${escapeXml(sub)}</text>` +
    `</g>`
  )
}

function roomLabels() {
  return ROOMS.map(([name, x, y]) => {
    const [sx, sy] = project(x, y, 0.75)
    const width = name.length * 7.2 + 20
    return `<g transform="translate(${sx.toFixed(1)} ${sy.toFixed(1)})"><rect x="${(-width / 2).toFixed(1)}" y="-10" width="${width.toFixed(1)}" height="18" rx="4" fill="#1d1d1f" stroke="#444441"/><text text-anchor="middle" y="3" font-size="10" font-weight="600" fill="#D3D1C7" letter-spacing="1">${name}</text></g>`
  }).join('')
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

  return cached.floor + items.map((item) => item.svg).join('') + roomLabels() + tags
}
