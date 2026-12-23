import {
  AGENTS,
  DEPTH,
  ROOMS,
  WIDTH,
  distance,
  seatOf,
  type AgentId,
  type AgentSim,
  type AgentTarget,
} from './isoOffice'
import type { SalaAtlas } from './salaAtlas'

/**
 * Sala dos agentes em pixel art isométrica, desenhada num canvas 2D com os
 * desenhos do atlas (salaAtlas.ts). O movimento continua em isoOffice
 * (posição em metros: u = x, ao longo da parede da direita; v = y, ao longo da
 * da esquerda); aqui só se desenha. Etiquetas, log e painel vão numa camada
 * SVG por cima.
 *
 * Tela: 1 m no chão = 40 px para o lado e 20 px para baixo (isométrico 2:1);
 * 1 m de altura ≈ 45 px.
 */

const HALF_W = 40
const HALF_H = 20
/** Pessoa sentada desce um pouco (a cadeira ou o sofá cobre as pernas). */
const SEAT_DROP = 9
/**
 * Na cadeira da mesa: as pernas (LEGS px de baixo) somem embaixo da mesa e o
 * corpo sobe até o assento (CHAIR_DROP negativo = sobe).
 */
const CHAIR_DROP = -6
const LEGS = 16
const DESK_TOP = 35

const TERMINAL_GREEN = '#7CF08A'
const TERMINAL_BG = '#0c120d'
const BACKGROUND = '#262b40'
const MONO = `'Courier New', ui-monospace, monospace`

const SHORT_NAMES: Record<AgentId, string> = {
  leitora: 'Leitora',
  robo: 'Robô',
  carteiro: 'E-mails',
  validador: 'Renda',
  triagem: 'Triagem',
  assistente: 'Assistente',
  seguranca: 'Segurança',
}

/** Uma fala do papo da copa, para a caixa de chat (at = Date.now()). */
export type CopaMessage = { who: AgentId; text: string; at: number }
/** Quantas falas a caixa de chat guarda (com barra de rolagem). */
const CHAT_LINES = 10
/** Por quanto tempo aparece o "..." em cima de quem acabou de falar. */
const SPEAKING_MS = 4_500

/** Centro da mesinha da copa (quem está no café olha para ela). */
const COPA_TABLE: [number, number] = [7.5, 8.55]
/** Portas na meia-parede entre as salas e a copa (metro inteiro). */
const DOOR_CELLS = new Set([3, 9, 14, 20])
const ROOM_WALLS = [6, 12, 18]

const MIN_ZOOM = 1
/** Até 4 pixels de tela por pixel do desenho. */
const MAX_SCALE = 4

/** Linhas da folha de cada pessoa: S, SW, W, NW, N, NE, E, SE. */
const ROW_NE = 5

function escapeXml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Ponto do chão (metros) e altura (px) → desenho (px). */
function iso(u: number, v: number, lift = 0): [number, number] {
  return [(u - v) * HALF_W, (u + v) * HALF_H - lift]
}

/** Para onde a pessoa olha (linha da folha), andando de (du, dv). */
function rowFor(du: number, dv: number) {
  const sx = du - dv
  const sy = (du + dv) / 2
  let angle = Math.atan2(-sx, sy)
  if (angle < 0) angle += Math.PI * 2
  return Math.round(angle / (Math.PI / 4)) % 8
}

/** Janela com título, como as do Windows antigo (na camada SVG). */
function retroWindow(x: number, y: number, width: number, height: number, title: string, body: string) {
  return (
    `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" font-family="${MONO}" font-weight="700">` +
    `<rect width="${width}" height="${height}" fill="#1a1f27" stroke="#5b6478" stroke-width="2" opacity=".96"/>` +
    `<rect x="2" y="2" width="${width - 4}" height="16" fill="#3a4252"/>` +
    `<text x="8" y="14" font-size="10" fill="#dfe6f2">${escapeXml(title)}</text>` +
    `<rect x="${width - 50}" y="5" width="11" height="10" fill="#9aa3b2"/><rect x="${width - 36}" y="5" width="11" height="10" fill="#9aa3b2"/><rect x="${width - 22}" y="5" width="11" height="10" fill="#d9534f"/>` +
    `<rect x="4" y="20" width="${width - 8}" height="${height - 24}" fill="${TERMINAL_BG}"/>` +
    body +
    `</g>`
  )
}

/** Um desenho do atlas num ponto do chão (canto do móvel mais longe de quem olha). */
type Placed = { key: string; u: number; v: number; lift?: number }

/**
 * Peça que entra na ordem de desenho: área no chão (do canto de trás ao da
 * frente), retângulo na tela e o que desenhar.
 */
type Piece = {
  fu: number
  fv: number
  nu: number
  nv: number
  rect: [number, number, number, number]
  sprites: Placed[]
  /** Lugar onde uma pessoa senta (cadeira, sofá ou poltrona). */
  seats?: Array<[number, number]>
  /** Mesa deste agente (recebe os papéis). */
  deskOf?: AgentId
  /** Plaquinha da sala presa nesta meia-parede: [nome, u do centro]. */
  plaque?: [string, number]
  /** Pedestal com o nome da área. */
  post?: string
}

type Group = { sprites: Placed[]; seats?: Array<[number, number]>; deskOf?: AgentId; plaque?: [string, number] }

type Person = { id: AgentId; row: number }

/** Salas de cima: porta de cada uma (metro da meia-parede). */
function doorOfRoom(x: number) {
  return [...DOOR_CELLS].find((cell) => cell >= x - 3 && cell < x + 3)
}

/**
 * Plaquinha com o nome da sala, de frente para quem olha (ao longo de u, por
 * isso inclinada meio pixel para baixo a cada pixel para o lado).
 */
function drawPlaque(
  ctx: CanvasRenderingContext2D,
  name: string,
  u: number,
  v: number,
  lift: number,
  slope: 0.5 | -0.5,
  align: 'center' | 'right' = 'center',
) {
  const [x, y] = iso(u, v, lift)
  ctx.save()
  ctx.translate(Math.round(x), Math.round(y))
  ctx.transform(1, slope, 0, 1, 0, 0)
  ctx.font = `bold 8px ${MONO}`
  // Nome comprido em duas linhas, para a placa caber ao lado da porta.
  const words = name.split(' ')
  const split = name.length > 12 && words.length > 1 ? Math.ceil(words.length / 2) : words.length
  const lines = split < words.length ? [words.slice(0, split).join(' '), words.slice(split).join(' ')] : [name]
  const width = Math.ceil(Math.max(...lines.map((line) => ctx.measureText(line).width))) + 10
  const height = lines.length * 9 + 2
  // 'right': a ponta direita da placa fica em u (antes do vão da porta).
  const left = align === 'right' ? -width : -Math.round(width / 2)
  const top = -Math.round(height / 2) - 1
  ctx.fillStyle = 'rgba(20, 22, 35, 0.35)'
  ctx.fillRect(left + 1, top + 2, width, height + 3)
  ctx.fillStyle = '#7a4a24'
  ctx.fillRect(left - 1, top, width + 2, height + 4)
  ctx.fillStyle = '#1f2a44'
  ctx.fillRect(left + 1, top + 2, width - 2, height)
  ctx.fillStyle = '#e8c46a'
  ctx.fillRect(left + 1, top + 2, width - 2, 1)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f6efd6'
  lines.forEach((line, index) => ctx.fillText(line, left + width / 2, top + 7.5 + index * 9))
  ctx.restore()
}

/** Plaquinha num pedestal (áreas sem porta), de frente para quem olha. */
function drawPost(ctx: CanvasRenderingContext2D, name: string, u: number, v: number) {
  const [x, y] = iso(u, v)
  ctx.fillStyle = 'rgba(20, 22, 35, 0.3)'
  ctx.fillRect(Math.round(x) - 5, Math.round(y) - 1, 11, 3)
  ctx.fillStyle = '#3a3d46'
  ctx.fillRect(Math.round(x) - 4, Math.round(y) - 2, 9, 3)
  ctx.fillStyle = '#6b6f7a'
  ctx.fillRect(Math.round(x), Math.round(y) - 60, 2, 59)
  drawPlaque(ctx, name, u, v, 64, 0.5)
}

/** Áreas sem porta: pedestal na entrada (u, v). */
const POSTS: Record<string, [number, number]> = {
  ATENDIMENTO: [12.25, 10.55],
  'FALHAS E SEGURANÇA': [17.3, 10.55],
}

/** Uma mesa com cadeira, monitores e teclado. */
function deskSprites(x: number, y: number, withAgent: boolean): { desk: Placed[]; chair: Placed } {
  const desk: Placed[] = [
    { key: 'straight-office-desk_sw', u: x, v: y },
    withAgent
      ? { key: 'dual-monitors-on-an-arm_sw', u: x + 0.25, v: y + 0.08, lift: DESK_TOP }
      : { key: 'desktop-computer-with-monitor_sw', u: x + 0.55, v: y + 0.1, lift: DESK_TOP },
    { key: 'keyboard-and-mouse-set_sw', u: x + 0.55, v: y + 0.5, lift: DESK_TOP },
  ]
  if (!withAgent) desk.push({ key: 'small-desk-plant-in-a-square-pot_sw', u: x + 1.3, v: y + 0.15, lift: DESK_TOP })
  // Na mesa do agente, cadeira de encosto baixo: dá para ver a pessoa sentada de costas.
  return {
    desk,
    chair: withAgent ? { key: 'visitor-chair_ne', u: x + 0.525, v: y + 1.075 } : { key: 'mesh-task-chair_ne', u: x + 0.475, v: y + 1.025 },
  }
}

/** Chão, paredes do fundo, quadros e tapetes (não mudam). */
function backgroundSprites(): Placed[] {
  const list: Placed[] = []
  for (let i = 0; i < WIDTH; i++) {
    for (let j = 0; j < DEPTH; j++) {
      const floor =
        j < 6
          ? 'office-floor-blue-carpet-tiles'
          : i < 12
            ? 'office-floor-oak-laminate'
            : i < 17
              ? 'office-floor-grey-carpet-tiles'
              : 'office-floor-grey-vinyl-tiles'
      list.push({ key: `${floor}_sw`, u: i, v: j })
    }
  }
  list.push({ key: 'rug-office-warmgrey-2x2_sw', u: 6.5, v: 7.55 })
  list.push({ key: 'rug-office-2x3_se', u: 12.4, v: 8.8 })

  // Parede do fundo à direita (ao longo de u) e à esquerda (ao longo de v).
  const windows = new Set([1, 2, 7, 8, 13, 14, 19, 20])
  list.push({ key: 'office-wall-corner-cap_sw', u: -0.15, v: -0.15 })
  for (let i = 0; i < WIDTH; i++) {
    list.push({ key: `office-wall-white-${windows.has(i) ? 'window' : 'plain'}_sw`, u: i, v: -0.15 })
  }
  list.push({ key: 'office-wall-end_sw', u: WIDTH, v: -0.15 })
  for (let j = 0; j < DEPTH; j++) {
    const kind = j === 2 || j === 3 ? 'window' : j === 9 ? 'door' : 'plain'
    list.push({ key: `office-wall-white-${kind}_se`, u: -0.15, v: j })
  }
  list.push({ key: 'office-wall-end_se', u: -0.15, v: DEPTH })

  const decor: Array<[string, number]> = [
    ['wall-clock', 4],
    ['wall-poster-chart', 10],
    ['wall-shelf-binders', 11],
    ['wall-poster-calendar', 16],
    ['wall-picture-landscape', 17],
    ['wall-cork-board', 22],
  ]
  for (const [key, i] of decor) list.push({ key: `${key}_sw`, u: i, v: -0.15 })
  list.push({ key: 'wall-picture-landscape_se', u: -0.15, v: 5 })
  list.push({ key: 'wall-poster-certificate_se', u: -0.15, v: 7 })
  return list
}

/** Tudo que fica de pé no chão (desenhado de trás para a frente, junto com as pessoas). */
function furnitureGroups(): Group[] {
  const groups: Group[] = []
  const one = (key: string, u: number, v: number, seats?: Array<[number, number]>) => groups.push({ sprites: [{ key, u, v }], seats })

  // Meia-parede entre as salas e a copa, com portas, e as paredes entre as salas.
  // Plaquinha de cada sala de cima ao lado da porta (presa no metro antes dela).
  const plaques = new Map<number, [string, number]>()
  for (const [name, x, y] of ROOMS) {
    const door = y < 1 ? doorOfRoom(x) : undefined
    if (door !== undefined) plaques.set(door - 1, [name, door - 0.08])
  }
  for (let i = 0; i < WIDTH; i++) {
    groups.push({
      sprites: [{ key: `office-half-wall-grey-${DOOR_CELLS.has(i) ? 'doorway' : 'plain'}_sw`, u: i, v: 5.925 }],
      plaque: plaques.get(i),
    })
  }
  one('office-half-wall-end_sw', WIDTH, 5.925)
  for (const wall of ROOM_WALLS) {
    for (let j = 0; j < 6; j++) one('office-half-wall-grey-plain_se', wall - 0.075, j)
    one('office-half-wall-corner-cap_sw', wall - 0.075, 5.925)
  }
  // Divisória baixa entre o atendimento e falhas e segurança.
  one('low-partition-panel_se', 16.975, 6.1)
  one('low-partition-panel_se', 16.975, 7.1)

  // Mesas: a do agente e uma vazia em cada sala; nas mesas da copa, só a do agente.
  for (const id of Object.keys(AGENTS) as AgentId[]) {
    const [x, y] = AGENTS[id].desk
    const { desk, chair } = deskSprites(x, y, true)
    groups.push({ sprites: desk, deskOf: id })
    groups.push({ sprites: [chair], seats: [seatOf(id)] })
  }
  for (const x of [3.6, 9.6, 15.6, 21.6]) {
    const { desk, chair } = deskSprites(x, 2, false)
    groups.push({ sprites: desk })
    groups.push({ sprites: [chair] })
  }

  // Arquivos, estantes, plantas e impressora.
  one('four-drawer-filing-cabinet_sw', 0.3, 0.15)
  one('four-drawer-filing-cabinet_sw', 12.35, 0.15)
  one('open-shelf-with-binders_sw', 6.3, 0.15)
  one('open-shelf-with-binders_sw', 18.3, 0.15)
  one('printer-copier-on-cabinet_sw', 15.9, 0.15)
  for (const x of [4.85, 10.85, 16.85, 22.85]) one('large-plant-in-a-planter-box_sw', x, 0.15)

  // Copa: balcão do café, bebedouro, lanches, mesinha e sofás.
  one('snack-shelf_se', 0.15, 6.2)
  groups.push({
    sprites: [
      { key: 'counter-straight_se', u: 0.15, v: 7.05 },
      { key: 'coffee-mug-and-thermos_sw', u: 0.3, v: 7.4, lift: 39 },
    ],
  })
  one('counter-straight_se', 0.15, 8.05)
  one('water-cooler_se', 0.2, 9.95)
  one('small-round-meeting-table_sw', 7, 8.05)
  one('waiting-room-three-seat-sofa_ne', 4, 9.25, [AGENTS.leitora.sofa, AGENTS.robo.sofa])
  one('waiting-room-three-seat-sofa_ne', 9.6, 9.25, [AGENTS.carteiro.sofa, AGENTS.validador.sofa])
  for (const id of ['triagem', 'assistente', 'seguranca'] as AgentId[]) {
    const [su, sv] = AGENTS[id].sofa
    one('waiting-room-armchair_ne', su - 0.4, sv - 0.25, [AGENTS[id].sofa])
  }

  // Atendimento, falhas e segurança.
  one('whiteboard-on-stand_se', 12.2, 6.45)
  one('cork-board-on-stand_sw', 21.5, 6.25)
  one('server-rack_sw', 23.3, 6.2)
  one('paper-shredder_sw', 17.4, 6.3)
  one('fire-extinguisher_sw', 23.6, 10.5)
  one('large-plant-in-a-planter-box_sw', 0.3, 10.45)
  return groups
}

export class OfficePixel {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D
  private readonly overlay: SVGSVGElement
  private readonly background: HTMLCanvasElement
  /** Canto de cima à esquerda do fundo, em px do desenho. */
  private readonly origin: [number, number]
  private readonly furniture: Piece[]
  private readonly people = {} as Record<AgentId, Person>
  private readonly resizeObserver: ResizeObserver
  private width = 1
  private height = 1
  private dpr = 1
  /** Escala que mostra o escritório inteiro (zoom 1). */
  private fit = 1
  /** Ponto do desenho no centro da tela. */
  private center: [number, number] = [0, 0]
  private drag: { x: number; y: number; center: [number, number] } | null = null
  private activity: number[] = []
  private lastSample = -1
  private started = false
  private readonly chat: { root: HTMLDivElement; body: HTMLDivElement }
  private chatPos: [number, number] | null = null
  private chatDrag: { dx: number; dy: number } | null = null
  private chatKey = ''
  zoom = 1
  onZoomChange: ((zoom: number) => void) | null = null

  constructor(
    private readonly container: HTMLElement,
    private readonly atlas: SalaAtlas,
    private readonly options: { wheelNeedsCtrl: boolean },
  ) {
    this.canvas = document.createElement('canvas')
    this.canvas.style.display = 'block'
    this.canvas.style.width = '100%'
    this.canvas.style.height = '100%'
    this.canvas.style.touchAction = 'none'
    this.canvas.style.imageRendering = 'pixelated'
    container.appendChild(this.canvas)
    const ctx = this.canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D indisponível.')
    this.ctx = ctx

    this.overlay = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    this.overlay.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none')
    container.appendChild(this.overlay)
    this.chat = this.buildChat()

    // Fundo pronto num canvas só (chão, paredes, quadros e tapetes).
    const [left] = iso(0, DEPTH)
    const [right] = iso(WIDTH, 0)
    const [, bottom] = iso(WIDTH, DEPTH)
    this.origin = [left - 12, -135]
    this.background = document.createElement('canvas')
    this.background.width = right - left + 24
    this.background.height = bottom + 135 + 12
    const bg = this.background.getContext('2d')
    if (bg) {
      bg.imageSmoothingEnabled = false
      for (const sprite of backgroundSprites()) this.drawSprite(bg, sprite, -this.origin[0], -this.origin[1])
      // Copa: plaquinha na parede da esquerda, perto da porta.
      bg.save()
      bg.translate(-this.origin[0], -this.origin[1])
      drawPlaque(bg, 'COPA', 0.02, 8.3, 72, -0.5)
      bg.restore()
    }

    this.furniture = furnitureGroups().map((group) => this.piece(group))
    for (const [name, [u, v]] of Object.entries(POSTS)) {
      const [x, y] = iso(u, v)
      this.furniture.push({ fu: u - 0.05, fv: v - 0.05, nu: u + 0.05, nv: v + 0.05, rect: [x - 50, y - 80, 100, 84], sprites: [], post: name })
    }
    for (const id of Object.keys(AGENTS) as AgentId[]) this.people[id] = { id, row: ROW_NE }

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.resize()

    this.canvas.addEventListener('wheel', this.onWheel, { passive: false })
    this.canvas.addEventListener('dblclick', this.onDoubleClick)
    this.canvas.addEventListener('pointerdown', this.onPointerDown)
    this.canvas.addEventListener('pointermove', this.onPointerMove)
    this.canvas.addEventListener('pointerup', this.onPointerUp)
    this.canvas.addEventListener('pointercancel', this.onPointerUp)
  }

  dispose() {
    this.resizeObserver.disconnect()
    this.canvas.removeEventListener('wheel', this.onWheel)
    this.canvas.removeEventListener('dblclick', this.onDoubleClick)
    this.canvas.removeEventListener('pointerdown', this.onPointerDown)
    this.canvas.removeEventListener('pointermove', this.onPointerMove)
    this.canvas.removeEventListener('pointerup', this.onPointerUp)
    this.canvas.removeEventListener('pointercancel', this.onPointerUp)
    this.canvas.remove()
    this.overlay.remove()
    this.chat.root.remove()
  }

  /** Área no chão e retângulo na tela de um grupo de desenhos (o 1º manda). */
  private piece({ sprites, seats, deskOf, plaque }: Group): Piece {
    const main = sprites[0]
    const object = this.atlas.objects[main.key]
    const [left, right] = object?.footprint ?? [100, 100]
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const sprite of sprites) {
      const box = this.spriteBox(sprite)
      if (!box) continue
      minX = Math.min(minX, box[0])
      minY = Math.min(minY, box[1])
      maxX = Math.max(maxX, box[0] + box[2])
      maxY = Math.max(maxY, box[1] + box[3])
    }
    return {
      fu: main.u,
      fv: main.v,
      nu: main.u + left / 100,
      nv: main.v + right / 100,
      rect: [minX, minY, maxX - minX, maxY - minY],
      sprites,
      seats,
      deskOf,
      plaque,
    }
  }

  /** Onde o desenho cai (px do desenho): canto de cima à esquerda, largura e altura. */
  private spriteBox(sprite: Placed): [number, number, number, number] | null {
    const object = this.atlas.objects[sprite.key]
    const frame = this.atlas.frames[sprite.key]
    if (!object || !frame) return null
    const [left, right] = object.footprint
    const [x, y] = iso(sprite.u + left / 100, sprite.v + right / 100, sprite.lift ?? 0)
    // Mesmo arredondamento do pacote, para as peças vizinhas não descolarem.
    return [Math.floor(x + 0.501) - object.anchor[0], Math.floor(y + 0.501) - object.anchor[1], frame[2], frame[3]]
  }

  private drawSprite(ctx: CanvasRenderingContext2D, sprite: Placed, dx = 0, dy = 0) {
    const box = this.spriteBox(sprite)
    const frame = this.atlas.frames[sprite.key]
    if (!box || !frame) return
    ctx.drawImage(this.atlas.image, frame[0], frame[1], frame[2], frame[3], box[0] + dx, box[1] + dy, frame[2], frame[3])
  }

  private get scale() {
    return this.fit * this.zoom
  }

  private resize() {
    this.width = Math.max(1, this.container.clientWidth)
    this.height = Math.max(1, this.container.clientHeight)
    this.dpr = window.devicePixelRatio || 1
    this.canvas.width = Math.round(this.width * this.dpr)
    this.canvas.height = Math.round(this.height * this.dpr)
    this.overlay.setAttribute('viewBox', `0 0 ${this.width} ${this.height}`)
    const fitWidth = this.background.width * 1.02
    const fitHeight = this.background.height * 1.04
    this.fit = Math.min(this.width / fitWidth, this.height / fitHeight)
    if (!this.started) {
      // Abre com cada pixel do desenho do tamanho de um pixel da tela (pessoas
      // grandes como num jogo), olhando as salas de cima; "Ver tudo" volta ao zoom 1.
      this.started = true
      this.zoom = Math.min(this.maxZoom, Math.max(MIN_ZOOM, 1 / this.fit))
      this.center = [iso(8, 4)[0], iso(8, 4)[1] - 20]
      this.onZoomChange?.(this.zoom)
    }
    this.clampCenter()
    this.placeChat()
  }

  get maxZoom() {
    return MAX_SCALE / this.fit
  }

  private clampCenter() {
    const halfW = this.width / 2 / this.scale
    const halfH = this.height / 2 / this.scale
    const minX = this.origin[0]
    const minY = this.origin[1]
    const maxX = minX + this.background.width
    const maxY = minY + this.background.height
    const clamp = (value: number, low: number, high: number) => (low > high ? (low + high) / 2 : Math.min(high, Math.max(low, value)))
    this.center = [clamp(this.center[0], minX + halfW, maxX - halfW), clamp(this.center[1], minY + halfH, maxY - halfH)]
  }

  zoomBy(factor: number, clientX?: number, clientY?: number) {
    const before = this.zoom
    const zoom = Math.min(this.maxZoom, Math.max(MIN_ZOOM, before * factor))
    if (zoom === before) return
    if (clientX !== undefined && clientY !== undefined) {
      // Aproxima mantendo o ponto do mouse no mesmo lugar da tela.
      const rect = this.canvas.getBoundingClientRect()
      const ox = clientX - rect.left - this.width / 2
      const oy = clientY - rect.top - this.height / 2
      const k = 1 / (this.fit * before) - 1 / (this.fit * zoom)
      this.center = [this.center[0] + ox * k, this.center[1] + oy * k]
    }
    this.zoom = zoom
    this.clampCenter()
    this.onZoomChange?.(zoom)
  }

  /** Ver o escritório inteiro. */
  reset() {
    this.zoom = 1
    this.center = [this.origin[0] + this.background.width / 2, this.origin[1] + this.background.height / 2]
    this.clampCenter()
    this.onZoomChange?.(1)
  }

  private onWheel = (event: WheelEvent) => {
    if (this.options.wheelNeedsCtrl && !event.ctrlKey) return
    event.preventDefault()
    this.zoomBy(event.deltaY < 0 ? 1.15 : 1 / 1.15, event.clientX, event.clientY)
  }

  private onDoubleClick = (event: MouseEvent) => this.zoomBy(1.4, event.clientX, event.clientY)

  private onPointerDown = (event: PointerEvent) => {
    if (this.zoom <= 1.001) return
    this.drag = { x: event.clientX, y: event.clientY, center: [...this.center] }
    this.canvas.setPointerCapture(event.pointerId)
    this.canvas.style.cursor = 'grabbing'
  }

  private onPointerMove = (event: PointerEvent) => {
    const start = this.drag
    if (!start) return
    this.center = [start.center[0] - (event.clientX - start.x) / this.scale, start.center[1] - (event.clientY - start.y) / this.scale]
    this.clampCenter()
  }

  private onPointerUp = () => {
    this.drag = null
    this.canvas.style.cursor = this.zoom > 1.001 ? 'grab' : ''
  }

  render(
    sims: Record<AgentId, AgentSim>,
    targets: Record<AgentId, AgentTarget>,
    papers: Record<AgentId, number>,
    time: number,
    chat: CopaMessage[] = [],
  ) {
    const ctx = this.ctx
    const scale = this.scale * this.dpr
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = BACKGROUND
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    // Afastado (menos de 1 pixel de tela por pixel do desenho) suaviza; perto, pixels aparentes.
    ctx.imageSmoothingEnabled = scale < 1
    ctx.imageSmoothingQuality = 'high'
    ctx.setTransform(
      scale,
      0,
      0,
      scale,
      Math.round(this.canvas.width / 2 - this.center[0] * scale),
      Math.round(this.canvas.height / 2 - this.center[1] * scale),
    )
    ctx.drawImage(this.background, this.origin[0], this.origin[1])

    const ids = Object.keys(AGENTS) as AgentId[]
    type Drawable = { piece: Piece; person?: AgentId; seatOf?: number; extra?: Placed[] }
    const list: Drawable[] = this.furniture.map((piece) => ({ piece }))
    // Papéis na mesa de cada agente.
    ids.forEach((id) => {
      const desk = list.find((item) => item.piece.deskOf === id)
      const [x, y] = AGENTS[id].desk
      const count = Math.min(papers[id], 3)
      if (desk && count > 0) {
        desk.extra = Array.from({ length: count }, (_, sheet) => ({ key: 'stack-of-paper_sw', u: x + 1.2, v: y + 0.3, lift: DESK_TOP + sheet * 3 }))
      }
    })

    /** Quanto cada pessoa desce por estar sentada (0 = de pé). */
    const seated: Partial<Record<AgentId, number>> = {}
    for (const id of ids) {
      const sim = sims[id]
      const person = this.people[id]
      const walking = sim.path.length > 0 && sim.waiting <= 0
      const next = sim.path[0]?.to
      const atSeat = distance(sim.pos, seatOf(id)) < 0.05
      const atSofa = distance(sim.pos, AGENTS[id].sofa) < 0.05
      if (walking && next && distance(sim.pos, next) > 0.01) person.row = rowFor(next[0] - sim.pos[0], next[1] - sim.pos[1])
      else if (atSeat || atSofa) person.row = ROW_NE
      else if (sim.onBreak && sim.cup) person.row = rowFor(COPA_TABLE[0] - sim.pos[0], COPA_TABLE[1] - sim.pos[1])
      seated[id] = walking ? 0 : atSeat ? CHAIR_DROP : atSofa ? SEAT_DROP : 0

      const [fx, fy] = iso(sim.pos[0], sim.pos[1])
      const anchor = this.atlas.chars[id]?.anchor ?? [42, 120]
      const piece: Piece = {
        fu: sim.pos[0] - 0.15,
        fv: sim.pos[1] - 0.15,
        nu: sim.pos[0] + 0.15,
        nv: sim.pos[1] + 0.15,
        rect: [fx - anchor[0], fy - anchor[1], 84, 124],
        sprites: [],
      }
      let seatIndex: number | undefined
      if (seated[id]) {
        // Sentado: vai logo antes da cadeira ou do sofá (que cobre as pernas).
        seatIndex = list.findIndex((item) => item.piece.seats?.some((seat) => distance(seat, sim.pos) < 0.05))
        if (seatIndex >= 0) {
          const seat = list[seatIndex].piece
          piece.fu = seat.fu
          piece.fv = seat.fv
          piece.nu = seat.nu
          piece.nv = seat.nv
        } else seatIndex = undefined
      }
      list.push({ piece, person: id, seatOf: seatIndex })
    }

    for (const index of this.order(list)) {
      const item = list[index]
      if (item.person) this.drawPerson(ctx, item.person, sims[item.person], targets[item.person], time, seated[item.person] ?? 0)
      else {
        item.piece.sprites.forEach((sprite) => this.drawSprite(ctx, sprite))
        item.extra?.forEach((sprite) => this.drawSprite(ctx, sprite))
        if (item.piece.plaque) drawPlaque(ctx, item.piece.plaque[0], item.piece.plaque[1], 6.09, 42, 0.5, 'right')
        if (item.piece.post) drawPost(ctx, item.piece.post, item.piece.fu + 0.05, item.piece.fv + 0.05)
      }
    }

    // Balão de problema por cima de tudo.
    for (const id of ids) {
      if (targets[id].mood !== 'error') continue
      const [fx, fy] = iso(sims[id].pos[0], sims[id].pos[1], 78 - (seated[id] ?? 0))
      const bob = Math.round(Math.sin(time * 4) * 1.5)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(fx - 6, fy - 16 + bob, 12, 13)
      ctx.fillRect(fx - 1, fy - 3 + bob, 3, 3)
      ctx.fillStyle = '#E24B4A'
      ctx.fillRect(fx - 1, fy - 14 + bob, 3, 6)
      ctx.fillRect(fx - 1, fy - 7 + bob, 3, 2)
    }

    // Quem acabou de falar na copa ganha um balãozinho com "...".
    const last = chat[chat.length - 1]
    if (last && Date.now() - last.at < SPEAKING_MS && sims[last.who].onBreak) {
      const [fx, fy] = iso(sims[last.who].pos[0], sims[last.who].pos[1], 76)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(fx - 8, fy - 9, 16, 9)
      ctx.fillRect(fx - 4, fy, 3, 2)
      ctx.fillStyle = '#3a4252'
      const dots = Math.floor(time * 3) % 3
      for (let dot = 0; dot <= dots; dot++) ctx.fillRect(fx - 5 + dot * 4, fy - 5, 2, 2)
    }

    this.overlay.innerHTML = this.overlayMarkup(targets, time)
    this.updateChat(chat)
  }

  /**
   * Ordem de desenho (de trás para a frente): A vai antes de B quando a área
   * de A no chão termina antes da de B começar (regra do pacote); só compara
   * o que se cruza na tela. Quem está sentado vai logo antes do assento.
   */
  private order(list: Array<{ piece: Piece; seatOf?: number }>): number[] {
    const count = list.length
    const after: number[][] = Array.from({ length: count }, () => [])
    const incoming = new Array<number>(count).fill(0)
    const edge = (from: number, to: number) => {
      after[from].push(to)
      incoming[to] += 1
    }
    const overlaps = (a: Piece, b: Piece) =>
      a.rect[0] < b.rect[0] + b.rect[2] && b.rect[0] < a.rect[0] + a.rect[2] && a.rect[1] < b.rect[1] + b.rect[3] && b.rect[1] < a.rect[1] + a.rect[3]
    const eps = 0.001
    for (let i = 0; i < count; i++) {
      const seat = list[i].seatOf
      for (let j = i + 1; j < count; j++) {
        if (seat === j) {
          edge(i, j)
          continue
        }
        if (list[j].seatOf === i) {
          edge(j, i)
          continue
        }
        const a = list[i].piece
        const b = list[j].piece
        if (!overlaps(a, b)) continue
        const aBehind = a.nu <= b.fu + eps || a.nv <= b.fv + eps
        const bBehind = b.nu <= a.fu + eps || b.nv <= a.fv + eps
        if (aBehind && !bBehind) edge(i, j)
        else if (bBehind && !aBehind) edge(j, i)
        else if (!aBehind && !bBehind) {
          const aReach = Math.min(a.nu - b.fu, a.nv - b.fv)
          const bReach = Math.min(b.nu - a.fu, b.nv - a.fv)
          if (aReach <= bReach) edge(i, j)
          else edge(j, i)
        }
      }
    }
    const depth = (index: number) => {
      const piece = list[index].piece
      return piece.fu + piece.nu + piece.fv + piece.nv
    }
    const done = new Array<boolean>(count).fill(false)
    const result: number[] = []
    for (let round = 0; round < count; round++) {
      let pick = -1
      for (let i = 0; i < count; i++) {
        if (done[i] || incoming[i] > 0) continue
        if (pick < 0 || depth(i) < depth(pick)) pick = i
      }
      // Ciclo (não deveria acontecer): segue pelo mais ao fundo.
      if (pick < 0) {
        for (let i = 0; i < count; i++) if (!done[i] && (pick < 0 || depth(i) < depth(pick))) pick = i
      }
      done[pick] = true
      result.push(pick)
      for (const next of after[pick]) incoming[next] -= 1
    }
    return result
  }

  private drawPerson(ctx: CanvasRenderingContext2D, id: AgentId, sim: AgentSim, target: AgentTarget, time: number, drop: number) {
    const info = this.atlas.chars[id]
    if (!info) return
    const walking = sim.path.length > 0 && sim.waiting <= 0
    const handing = sim.carrying && sim.waiting > 0
    const clip = walking ? 'walk' : handing ? 'waving' : sim.cup && sim.onBreak ? 'drinking' : 'idle'
    const meta = info.clips[clip] ?? info.clips.idle
    const frameIndex = Math.floor(time * meta.fps + (id.length + AGENTS[id].desk[0]) * 0.37) % meta.frames
    const row = this.people[id].row
    const frame = this.atlas.frames[`${id}/${clip}/${row}/${frameIndex}`]
    if (!frame) return
    const [fx, fy] = iso(sim.pos[0], sim.pos[1])
    const left = Math.round(fx) - info.anchor[0] + frame[4]
    const top = Math.round(fy) - info.anchor[1] + frame[5] + drop
    // Sentado na cadeira: corta as pernas (ficam embaixo da mesa, atrás do assento).
    const height = drop === CHAIR_DROP ? Math.max(0, Math.min(frame[3], info.anchor[1] - LEGS - frame[5])) : frame[3]
    ctx.globalAlpha = target.mood === 'off' ? 0.45 : 1
    // Sombra no chão.
    ctx.fillStyle = 'rgba(20, 22, 35, 0.28)'
    ctx.beginPath()
    ctx.ellipse(Math.round(fx), Math.round(fy) + 1, 11, 5, 0, 0, Math.PI * 2)
    if (!drop) ctx.fill()
    ctx.drawImage(this.atlas.image, frame[0], frame[1], frame[2], height, left, top, frame[2], height)
    if (sim.carrying) {
      // Papel na mão.
      const px = Math.round(fx) + (row >= 5 || row === 0 ? 7 : -14)
      const py = Math.round(fy) - 34
      ctx.fillStyle = '#5b6478'
      ctx.fillRect(px - 1, py - 1, 9, 11)
      ctx.fillStyle = '#f6f3e8'
      ctx.fillRect(px, py, 7, 9)
      ctx.fillStyle = '#9aa3b2'
      ctx.fillRect(px + 1, py + 2, 5, 1)
      ctx.fillRect(px + 1, py + 4, 5, 1)
      ctx.fillRect(px + 1, py + 6, 3, 1)
    }
    ctx.globalAlpha = 1
  }

  /** Sem etiqueta em cima das pessoas: os nomes ficam só no chat; aqui, log e painel. */
  private overlayMarkup(targets: Record<AgentId, AgentTarget>, time: number) {
    let markup = ''
    // Log e painel só quando há espaço (no celular, ficam de fora).
    if (this.width >= 720) markup += this.terminal(targets, time) + this.controlPanel(targets, time)
    return markup
  }

  /**
   * Caixa de chat única (as falas não vão nas etiquetas, para a sala não ficar
   * poluída): janela de verdade por cima da cena, com as últimas falas, barra
   * de rolagem e arrastável pela barra de título. Começa embaixo à direita,
   * acima dos botões de zoom (no celular, embaixo à esquerda).
   */
  private buildChat() {
    const root = document.createElement('div')
    root.style.cssText =
      `position:absolute;z-index:2;display:flex;flex-direction:column;background:#1a1f27;border:2px solid #5b6478;` +
      `font:700 9.5px ${MONO};opacity:.96;user-select:none;box-sizing:border-box`
    const bar = document.createElement('div')
    bar.style.cssText = 'height:16px;margin:2px;background:#3a4252;display:flex;align-items:center;justify-content:space-between;padding:0 3px 0 6px;cursor:move;touch-action:none'
    const title = document.createElement('span')
    title.textContent = 'sala.chat'
    title.style.cssText = 'color:#dfe6f2;font-size:10px'
    const buttons = document.createElement('span')
    buttons.style.cssText = 'display:flex;gap:3px'
    for (const color of ['#9aa3b2', '#9aa3b2', '#d9534f']) {
      const square = document.createElement('span')
      square.style.cssText = `width:11px;height:10px;background:${color};display:block`
      buttons.appendChild(square)
    }
    bar.append(title, buttons)
    const body = document.createElement('div')
    body.style.cssText =
      'flex:1;margin:0 2px 2px;padding:4px 6px;background:' + TERMINAL_BG + ';overflow-y:auto;scrollbar-width:thin;scrollbar-color:#5b6478 ' + TERMINAL_BG + ';line-height:13px'
    root.append(bar, body)
    bar.addEventListener('pointerdown', (event) => {
      const rect = root.getBoundingClientRect()
      this.chatDrag = { dx: event.clientX - rect.left, dy: event.clientY - rect.top }
      bar.setPointerCapture(event.pointerId)
    })
    bar.addEventListener('pointermove', (event) => {
      if (!this.chatDrag) return
      const box = this.container.getBoundingClientRect()
      this.chatPos = [event.clientX - box.left - this.chatDrag.dx, event.clientY - box.top - this.chatDrag.dy]
      this.placeChat()
    })
    const stop = () => {
      this.chatDrag = null
    }
    bar.addEventListener('pointerup', stop)
    bar.addEventListener('pointercancel', stop)
    this.container.appendChild(root)
    return { root, body }
  }

  /** Tamanho fixo (6 linhas à vista) e posição dentro da sala. */
  private placeChat() {
    const wide = this.width >= 720
    const width = Math.min(330, this.width - 16)
    const height = wide ? 30 + 6 * 13 : 30 + 3 * 13
    const [x, y] = this.chatPos ?? [wide ? this.width - width - 8 : 8, this.height - height - 50]
    const left = Math.min(Math.max(0, x), this.width - width)
    const top = Math.min(Math.max(0, y), this.height - height)
    if (this.chatPos) this.chatPos = [left, top]
    Object.assign(this.chat.root.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` })
  }

  /** Últimas falas (CHAT_LINES); rola sozinho para a mais nova, se ninguém estiver lendo as de cima. */
  private updateChat(chat: CopaMessage[]) {
    const last = chat[chat.length - 1]
    const key = `${chat.length}:${last?.at ?? 0}`
    if (key === this.chatKey) return
    this.chatKey = key
    const body = this.chat.body
    const atBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 4
    body.replaceChildren()
    const lines = chat.slice(-CHAT_LINES)
    if (lines.length === 0) {
      const empty = document.createElement('div')
      empty.textContent = 'tudo quieto por aqui...'
      empty.style.color = '#a9b3a9'
      body.appendChild(empty)
      return
    }
    for (const message of lines) {
      const row = document.createElement('div')
      const name = document.createElement('span')
      name.textContent = `${SHORT_NAMES[message.who]}: `
      name.style.color = AGENTS[message.who].color
      const text = document.createElement('span')
      text.textContent = message.text
      text.style.color = '#e9efe9'
      row.append(name, text)
      body.appendChild(row)
    }
    if (atBottom || lines.length <= 1) body.scrollTop = body.scrollHeight
  }

  /** Janela de log com o que cada agente está fazendo agora. */
  private terminal(targets: Record<AgentId, AgentTarget>, time: number) {
    const lines = (Object.keys(AGENTS) as AgentId[]).map((id, index) => {
      const target = targets[id]
      const text =
        target.mood === 'working'
          ? target.flash ?? target.task
          : target.mood === 'error'
            ? `problema: ${target.task}`
            : target.mood === 'off'
              ? 'desligado'
              : 'aguardando...'
      const shown = text.length > 34 ? `${text.slice(0, 33)}…` : text
      return (
        `<text x="10" y="${36 + index * 13}" font-size="9.5"><tspan fill="${target.mood === 'error' ? '#ff6b6b' : '#f2e27a'}">${escapeXml(SHORT_NAMES[id])}:</tspan>` +
        `<tspan fill="#e9efe9"> ${escapeXml(shown)}</tspan></text>`
      )
    })
    const cursor = Math.floor(time * 2) % 2 ? `<rect x="10" y="${30 + 7 * 13}" width="6" height="9" fill="${TERMINAL_GREEN}"/>` : ''
    return retroWindow(this.width - 298, 8, 290, 132, 'agentes.log', lines.join('') + cursor)
  }

  /** Gráfico de quantos agentes estão trabalhando, amostrado a cada 2 s. */
  private controlPanel(targets: Record<AgentId, AgentTarget>, time: number) {
    const ids = Object.keys(AGENTS) as AgentId[]
    const working = ids.filter((id) => targets[id].mood === 'working').length
    if (this.lastSample < 0 || time - this.lastSample > 2 || time < this.lastSample) {
      this.lastSample = time
      this.activity.push(working)
      if (this.activity.length > 40) this.activity.shift()
    }
    const chartW = 214
    const chartH = 66
    const path = this.activity
      .map((value, index) => {
        const px = 14 + (index / 39) * chartW
        const py = 30 + chartH - (value / ids.length) * (chartH - 4)
        return `${index === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)}`
      })
      .join(' ')
    const level = working === 0 ? 'PARADO' : working <= 2 ? 'BAIXA' : working <= 4 ? 'MÉDIA' : 'ALTA'
    const body =
      `<line x1="14" y1="30" x2="14" y2="${30 + chartH}" stroke="#5b6478"/><line x1="14" y1="${30 + chartH}" x2="${14 + chartW}" y2="${30 + chartH}" stroke="#5b6478"/>` +
      (path ? `<path d="${path}" fill="none" stroke="${TERMINAL_GREEN}" stroke-width="2"/>` : '') +
      `<text x="10" y="${30 + chartH + 18}" font-size="9.5" fill="#e9efe9">ATIVIDADE ATUAL: <tspan fill="${TERMINAL_GREEN}">${level} (${working}/${ids.length})</tspan></text>`
    return retroWindow(8, this.height - 132, 250, 124, 'PAINEL DE CONTROLE', body)
  }
}
