import * as THREE from 'three'
import {
  AGENTS,
  DEPTH,
  ROOMS,
  TAG_HEIGHT,
  WIDTH,
  distance,
  layoutTags,
  seatOf,
  tagText,
  type AgentId,
  type AgentSim,
  type AgentTarget,
  type Mood,
  type TagBox,
} from './isoOffice'

/**
 * Sala dos agentes em pixel art isométrica: a cena é montada em 3D (three.js),
 * com luz em 3 tons e sombra dura, e desenhada em baixa resolução e ampliada
 * sem suavizar (cada "pixel" do desenho vira um quadradinho na tela). O movimento continua em isoOffice (posição em ladrilhos);
 * aqui só se desenha. Etiquetas, log e painel vão numa camada SVG por cima.
 *
 * Coordenadas: ladrilho (x, y, altura z) → three.js (x, z, y).
 */

const COLORS = {
  carpetA: '#414a6e',
  carpetB: '#3c4466',
  carpetLine: '#343b5a',
  wall: '#e3ddcf',
  wallTrim: '#8f8a7d',
  partition: '#c3c2ba',
  partitionCap: '#ecebe4',
  partitionFrame: '#8d8c86',
  desk: '#b8733c',
  deskDrawer: '#9c5f2f',
  monitor: '#22252b',
  keyboard: '#3a3d44',
  chair: '#36548a',
  chairBase: '#23262c',
  sofa: '#4b6c93',
  sofaBack: '#3f5e82',
  paper: '#f6f3e8',
  screenOff: '#15181d',
  glass: '#9cc6ea',
  frame: '#4a5566',
  pants: '#2d3240',
}
const TERMINAL_GREEN = '#7CF08A'
const TERMINAL_BG = '#0c120d'
const MONO = `'Courier New', ui-monospace, monospace`

/** Pele e cabelo de cada pessoa (o robô continua robô). */
const LOOKS: Partial<Record<AgentId, { skin: string; hair: string; headset?: boolean; long?: boolean }>> = {
  leitora: { skin: '#f1c27d', hair: '#5a3825', long: true },
  carteiro: { skin: '#8d5524', hair: '#1b1b1b' },
  validador: { skin: '#e0ac69', hair: '#3b2a1a' },
  triagem: { skin: '#c68642', hair: '#2b1a10', long: true },
  assistente: { skin: '#f5c9b3', hair: '#9c5a1f', headset: true, long: true },
  seguranca: { skin: '#a26a42', hair: '#111111' },
}

const MOOD_LABEL: Record<Mood, string> = {
  working: 'TRABALHANDO',
  idle: 'NA COPA',
  off: 'DESLIGADO',
  error: 'COM PROBLEMA',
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

/** Centro da mesinha da copa (quem está no café olha para ela). */
const COPA_TABLE: [number, number] = [7.5, 8.55]
/** Tamanho de cada pixel da arte, em pixels da tela. */
const PIXEL = 3
/** A sala abre aproximada (pessoas grandes, como num jogo); "Ver tudo" volta para 1. */
export const START_ZOOM = 1.7

/** Luz em 3 tons (sombra, meio-tom, luz), como em sprite de pixel art. */
const toonSteps = (() => {
  const texture = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat)
  texture.minFilter = THREE.NearestFilter
  texture.magFilter = THREE.NearestFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return texture
})()

function toon(options: THREE.MeshToonMaterialParameters) {
  return new THREE.MeshToonMaterial({ gradientMap: toonSteps, ...options })
}
const MIN_ZOOM = 1
export const MAX_ZOOM = 4

function escapeXml(text: string) {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
}

const materials = new Map<string, THREE.MeshToonMaterial>()

/** Material fosco (um por cor, reaproveitado nos móveis). */
function mat(color: string) {
  let found = materials.get(color)
  if (!found) {
    found = toon({ color })
    materials.set(color, found)
  }
  return found
}

const unitBox = new THREE.BoxGeometry(1, 1, 1)

/** Caixa em ladrilhos: canto (x, y), altura z, tamanho w × d × h. */
function box(x: number, y: number, z: number, w: number, d: number, h: number, material: THREE.Material | string) {
  const mesh = new THREE.Mesh(unitBox, typeof material === 'string' ? mat(material) : material)
  mesh.scale.set(w, h, d)
  mesh.position.set(x + w / 2, z + h / 2, y + d / 2)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** Peça do boneco, em coordenadas locais (centro em x, y, z; frente para +z). */
function part(w: number, h: number, d: number, x: number, y: number, z: number, material: THREE.Material) {
  const mesh = new THREE.Mesh(unitBox, material)
  mesh.scale.set(w, h, d)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  return mesh
}

function carpetTexture() {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH * size
  canvas.height = DEPTH * size
  const context = canvas.getContext('2d')!
  for (let x = 0; x < WIDTH; x += 1) {
    for (let y = 0; y < DEPTH; y += 1) {
      context.fillStyle = (x + y) % 2 ? COLORS.carpetA : COLORS.carpetB
      context.fillRect(x * size, y * size, size, size)
      // Pontinhos do carpete.
      context.fillStyle = 'rgba(255,255,255,0.035)'
      for (let dot = 0; dot < 18; dot += 1) {
        context.fillRect(x * size + ((dot * 37) % size), y * size + ((dot * 23 + x * 7) % size), 2, 2)
      }
      context.strokeStyle = COLORS.carpetLine
      context.lineWidth = 2
      context.strokeRect(x * size, y * size, size, size)
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function plant(scene: THREE.Group, x: number, y: number) {
  scene.add(box(x, y, 0, 0.4, 0.4, 0.35, '#7a6f66'))
  const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), mat('#4f8a24'))
  leaves.position.set(x + 0.2, 0.68, y + 0.2)
  leaves.castShadow = true
  scene.add(leaves)
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), mat('#6aa832'))
  top.position.set(x + 0.24, 0.95, y + 0.16)
  top.castShadow = true
  scene.add(top)
}

function deskBase(scene: THREE.Group, x: number, y: number) {
  scene.add(box(x, y, 0.36, 1.6, 0.8, 0.07, COLORS.desk))
  scene.add(box(x + 1.15, y + 0.05, 0, 0.4, 0.7, 0.36, COLORS.deskDrawer))
  scene.add(box(x + 1.2, y + 0.75, 0.2, 0.3, 0.02, 0.03, '#e0c9a6'))
  scene.add(box(x + 1.2, y + 0.75, 0.08, 0.3, 0.02, 0.03, '#e0c9a6'))
  scene.add(box(x + 0.05, y + 0.05, 0, 0.06, 0.7, 0.36, COLORS.deskDrawer))
}

function monitor(scene: THREE.Group, x: number, y: number) {
  scene.add(box(x + 0.64, y + 0.15, 0.43, 0.12, 0.12, 0.1, COLORS.monitor))
  scene.add(box(x + 0.45, y + 0.1, 0.52, 0.5, 0.14, 0.38, COLORS.monitor))
  scene.add(box(x + 0.35, y + 0.5, 0.43, 0.55, 0.16, 0.025, COLORS.keyboard))
}

/** Tela do monitor, na frente dele (virada para a cadeira). */
function screen(x: number, y: number) {
  const material = toon({ color: COLORS.screenOff, emissive: '#000000' })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), material)
  mesh.position.set(x + 0.7, 0.71, y + 0.245)
  return { mesh, material }
}

function officeChair(scene: THREE.Group, x: number, y: number) {
  scene.add(box(x + 0.72, y + 1.17, 0, 0.08, 0.08, 0.22, COLORS.chairBase))
  scene.add(box(x + 0.5, y + 0.98, 0, 0.52, 0.48, 0.03, COLORS.chairBase))
  scene.add(box(x + 0.5, y + 0.98, 0.22, 0.52, 0.48, 0.08, COLORS.chair))
  scene.add(box(x + 0.5, y + 1.4, 0.3, 0.52, 0.08, 0.5, COLORS.chair))
}

function buildStatic(scene: THREE.Group) {
  // Chão: carpete e a borda da laje.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(WIDTH, DEPTH),
    toon({ map: carpetTexture() }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.set(WIDTH / 2, 0, DEPTH / 2)
  floor.receiveShadow = true
  scene.add(floor)
  scene.add(box(0, 0, -0.35, WIDTH, DEPTH, 0.349, '#1f2335'))

  // Paredes do fundo, claras, com rodapé, janelas e relógio.
  scene.add(box(0, -0.2, 0, WIDTH, 0.2, 1.75, COLORS.wall))
  scene.add(box(-0.2, -0.2, 0, 0.2, DEPTH + 0.2, 1.75, COLORS.wall))
  scene.add(box(0, 0, 0, WIDTH, 0.03, 0.12, COLORS.wallTrim))
  scene.add(box(0, 0, 0, 0.03, DEPTH, 0.12, COLORS.wallTrim))
  const glass = toon({ color: COLORS.glass, emissive: '#5c86ad', emissiveIntensity: 0.55 })
  for (const wx of [1.2, 7.2, 13.2, 19.2]) {
    scene.add(box(wx, 0, 0.72, 2.6, 0.04, 0.82, COLORS.frame))
    scene.add(box(wx + 0.08, 0.02, 0.78, 2.44, 0.04, 0.7, glass))
    scene.add(box(wx + 1.27, 0.03, 0.78, 0.06, 0.05, 0.7, COLORS.frame))
    scene.add(box(wx, 0, 0.68, 2.6, 0.12, 0.05, '#d6d0c2'))
  }
  scene.add(box(0, 1.5, 0.72, 0.04, 2.6, 0.82, COLORS.frame))
  scene.add(box(0.02, 1.58, 0.78, 0.04, 2.44, 0.7, glass))
  const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 24), mat('#f6f3e8'))
  clock.rotation.x = Math.PI / 2
  clock.position.set(5.2, 1.35, 0.03)
  scene.add(clock)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.04, 6, 24), mat('#2b2b2b'))
  rim.position.set(5.2, 1.35, 0.05)
  scene.add(rim)
  scene.add(box(5.18, 0.05, 1.35, 0.04, 0.02, 0.2, '#2b2b2b'))
  scene.add(box(5.2, 0.05, 1.33, 0.14, 0.02, 0.04, '#2b2b2b'))

  // Divisórias das baias, com moldura e filete claro em cima.
  const partition = (x: number, y: number, w: number, d: number, h = 0.9) => {
    scene.add(box(x, y, 0, w, d, h, COLORS.partition))
    scene.add(box(x - 0.01, y - 0.01, h, w + 0.02, d + 0.02, 0.05, COLORS.partitionCap))
    scene.add(box(x - 0.01, y - 0.01, 0, w + 0.02, d + 0.02, 0.06, COLORS.partitionFrame))
  }
  partition(6, 0, 0.12, 6)
  partition(12, 0, 0.12, 6)
  partition(18, 0, 0.12, 6)
  partition(0, 6, 2.6, 0.12)
  partition(3.9, 6, 4.45, 0.12)
  partition(9.65, 6, 4.45, 0.12)
  partition(15.4, 6, 4.7, 0.12)
  partition(21.4, 6, 2.6, 0.12)
  // Papéis presos nas divisórias.
  for (const [px, py] of [
    [1, 6.12],
    [5, 6.12],
    [11.2, 6.12],
    [16.6, 6.12],
    [22.4, 6.12],
  ]) {
    scene.add(box(px, py, 0.42, 0.3, 0.01, 0.36, COLORS.paper))
    scene.add(box(px + 0.12, py + 0.01, 0.74, 0.06, 0.01, 0.06, '#d9534f'))
  }
  for (const py of [1.2, 3.8]) {
    for (const wallX of [6.12, 12.12, 18.12]) scene.add(box(wallX, py, 0.45, 0.01, 0.3, 0.32, COLORS.paper))
  }

  for (const [x, y] of [
    [5.3, 0.4],
    [11.3, 0.4],
    [17.3, 0.4],
    [23.3, 0.4],
    [0.4, 10.3],
    [17.3, 10.3],
    [23.4, 7.6],
  ]) {
    plant(scene, x, y)
  }

  // Arquivos de aço.
  for (const fx of [0.4, 12.5]) {
    scene.add(box(fx, 0.3, 0, 0.6, 0.5, 0.95, '#a7abb1'))
    for (const fz of [0.3, 0.62]) scene.add(box(fx + 0.2, 0.8, fz, 0.2, 0.02, 0.04, '#5d6166'))
  }

  // Canto da triagem: divisória baixa e quadro de avisos colorido.
  scene.add(box(17, 6.12, 0, 0.12, 2.2, 0.55, COLORS.partition))
  scene.add(box(22.2, 6.2, 0.1, 1.4, 0.08, 0.9, '#c9a56b'))
  scene.add(box(22.35, 6.29, 0.45, 0.3, 0.01, 0.25, '#E24B4A'))
  scene.add(box(22.8, 6.29, 0.55, 0.3, 0.01, 0.25, '#EF9F27'))
  scene.add(box(23.2, 6.29, 0.4, 0.25, 0.01, 0.25, '#97C459'))

  const armchair = (x: number, y: number) => {
    scene.add(box(x, y, 0, 0.9, 0.8, 0.3, COLORS.sofa))
    scene.add(box(x, y + 0.6, 0.3, 0.9, 0.2, 0.38, COLORS.sofaBack))
    scene.add(box(x - 0.08, y, 0.1, 0.08, 0.8, 0.35, COLORS.sofaBack))
    scene.add(box(x + 0.9, y, 0.1, 0.08, 0.8, 0.35, COLORS.sofaBack))
  }
  armchair(12.6, 9.3)
  armchair(15.2, 9.9)
  armchair(18.2, 9.9)
  // Atendimento: balão de conversa na divisória. Segurança: escudo.
  scene.add(box(14.2, 6.2, 0.4, 0.9, 0.06, 0.5, '#F1EFE8'))
  scene.add(box(14.35, 6.24, 0.25, 0.2, 0.04, 0.18, '#F1EFE8'))
  scene.add(box(17.13, 8.75, 0.35, 0.04, 0.35, 0.4, '#5F5E5A'))
  scene.add(box(17.1, 8.83, 0.45, 0.03, 0.19, 0.22, '#97C459'))

  // Mesas vazias com cadeira, para a baia não ficar só com uma mesa.
  for (const x of [3.6, 9.6, 15.6, 21.6]) {
    deskBase(scene, x, 2)
    monitor(scene, x, 2)
    scene.add(screen(x, 2).mesh)
    officeChair(scene, x, 2)
  }

  // Copa: sofás, mesinha, cafeteira e bebedouro.
  const sofa = (x: number, y: number) => {
    scene.add(box(x, y, 0, 2.2, 0.8, 0.3, COLORS.sofa))
    scene.add(box(x, y + 0.6, 0.3, 2.2, 0.22, 0.4, COLORS.sofaBack))
    scene.add(box(x - 0.1, y, 0.1, 0.1, 0.8, 0.38, COLORS.sofaBack))
    scene.add(box(x + 2.2, y, 0.1, 0.1, 0.8, 0.38, COLORS.sofaBack))
  }
  sofa(4, 9.3)
  sofa(9.6, 9.3)
  scene.add(box(6.8, 8.1, 0.22, 1.4, 0.9, 0.06, COLORS.desk))
  scene.add(box(7.4, 8.45, 0, 0.2, 0.2, 0.22, COLORS.deskDrawer))
  scene.add(box(0.5, 7.2, 0, 0.7, 0.6, 0.9, '#444441'))
  scene.add(box(0.6, 7.3, 0.9, 0.5, 0.4, 0.15, '#E24B4A'))
  scene.add(box(0.5, 9, 0, 0.45, 0.45, 0.85, '#e8e6df'))
  const bottle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.17, 0.4, 12),
    toon({ color: '#8fc3e8', transparent: true, opacity: 0.85 }),
  )
  bottle.position.set(0.725, 1.05, 9.225)
  scene.add(bottle)
}

type Person = {
  root: THREE.Group
  body: THREE.Group
  legs: [THREE.Group, THREE.Group]
  arms: [THREE.Group, THREE.Group]
  cup: THREE.Group
  paper: THREE.Mesh
  light: THREE.MeshToonMaterial | null
  materials: THREE.MeshToonMaterial[]
  heading: number
}

function personMaterial(color: string, list: THREE.MeshToonMaterial[]) {
  const material = toon({ color })
  list.push(material)
  return material
}

function buildPerson(id: AgentId): Person {
  const info = AGENTS[id]
  const look = LOOKS[id] ?? { skin: '#f1c27d', hair: '#3b2a1a' }
  const list: THREE.MeshToonMaterial[] = []
  const shirt = personMaterial(info.color, list)
  const sleeve = personMaterial(new THREE.Color(info.color).multiplyScalar(0.82).getStyle(), list)
  const skin = personMaterial(info.robot ? '#9FE1CB' : look.skin, list)
  const pants = personMaterial(COLORS.pants, list)
  const shoes = personMaterial('#1b1d22', list)
  const hair = personMaterial(look.hair, list)
  const dark = personMaterial('#1b1b1b', list)
  const white = personMaterial('#f6f3e8', list)

  const root = new THREE.Group()
  const body = new THREE.Group()
  root.add(body)

  const legs: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()]
  legs.forEach((leg, index) => {
    leg.position.set(index ? 0.1 : -0.1, 0.34, 0)
    leg.add(part(0.15, 0.3, 0.16, 0, -0.15, 0, pants))
    leg.add(part(0.15, 0.06, 0.2, 0, -0.31, 0.02, shoes))
    body.add(leg)
  })

  body.add(part(0.44, 0.42, 0.28, 0, 0.55, 0, shirt))
  body.add(part(0.46, 0.06, 0.3, 0, 0.35, 0, pants))
  body.add(part(0.16, 0.08, 0.02, 0, 0.72, 0.14, white))

  const arms: [THREE.Group, THREE.Group] = [new THREE.Group(), new THREE.Group()]
  arms.forEach((arm, index) => {
    arm.position.set(index ? 0.28 : -0.28, 0.74, 0)
    arm.add(part(0.11, 0.3, 0.14, 0, -0.15, 0, sleeve))
    arm.add(part(0.1, 0.07, 0.12, 0, -0.33, 0, skin))
    body.add(arm)
  })

  let light: THREE.MeshToonMaterial | null = null
  if (info.robot) {
    body.add(part(0.38, 0.34, 0.34, 0, 0.94, 0, skin))
    body.add(part(0.3, 0.09, 0.02, 0, 0.96, 0.175, personMaterial('#1d3b33', list)))
    body.add(part(0.04, 0.14, 0.04, 0, 1.18, 0, dark))
    light = toon({ color: '#888780', emissive: '#888780', emissiveIntensity: 0.8 })
    list.push(light)
    body.add(part(0.09, 0.09, 0.09, 0, 1.28, 0, light))
  } else {
    body.add(part(0.34, 0.34, 0.32, 0, 0.93, 0, skin))
    body.add(part(0.05, 0.06, 0.01, -0.075, 0.95, 0.165, dark))
    body.add(part(0.05, 0.06, 0.01, 0.075, 0.95, 0.165, dark))
    body.add(part(0.1, 0.025, 0.01, 0, 0.86, 0.165, personMaterial('#b5654a', list)))
    body.add(part(0.37, 0.1, 0.35, 0, 1.12, -0.005, hair))
    body.add(part(0.37, look.long ? 0.36 : 0.22, 0.08, 0, look.long ? 0.95 : 1.01, -0.15, hair))
    body.add(part(0.04, 0.16, 0.3, -0.18, 1.02, -0.02, hair))
    body.add(part(0.04, 0.16, 0.3, 0.18, 1.02, -0.02, hair))
    if (look.headset) {
      body.add(part(0.42, 0.04, 0.06, 0, 1.18, 0, dark))
      body.add(part(0.05, 0.12, 0.1, -0.2, 0.96, 0, dark))
      body.add(part(0.05, 0.12, 0.1, 0.2, 0.96, 0, dark))
      body.add(part(0.03, 0.03, 0.14, 0.17, 0.86, 0.1, dark))
    }
  }

  // Xícara de café (mão direita) e o papel que leva para outro agente.
  const cup = new THREE.Group()
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.12, 10), white)
  cup.add(mug)
  const coffee = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.01, 10), personMaterial('#4a2f1d', list))
  coffee.position.y = 0.061
  cup.add(coffee)
  cup.position.set(0.3, 0.46, 0.14)
  cup.visible = false
  body.add(cup)

  const paper = part(0.26, 0.34, 0.02, 0, 0.55, 0.22, white)
  paper.visible = false
  body.add(paper)

  return { root, body, legs, arms, cup, paper, light, materials: list, heading: 0 }
}

type AgentDesk = { screen: THREE.MeshToonMaterial; papers: THREE.Mesh[] }

function buildAgentDesk(scene: THREE.Group, id: AgentId): AgentDesk {
  const [x, y] = AGENTS[id].desk
  deskBase(scene, x, y)
  monitor(scene, x, y)
  const { mesh, material } = screen(x, y)
  scene.add(mesh)
  officeChair(scene, x, y)
  const papers: THREE.Mesh[] = []
  for (let index = 0; index < 5; index += 1) {
    const sheet = box(x + 1.15, y + 0.15, 0.43 + index * 0.04, 0.32, 0.4, 0.03, COLORS.paper)
    sheet.rotation.y = (index % 2 ? 1 : -1) * 0.06
    sheet.visible = false
    scene.add(sheet)
    papers.push(sheet)
  }
  return { screen: material, papers }
}

function angleTo(from: [number, number], to: [number, number]) {
  return Math.atan2(to[0] - from[0], to[1] - from[1])
}

function lerpAngle(current: number, target: number, amount: number) {
  let delta = target - current
  while (delta > Math.PI) delta -= Math.PI * 2
  while (delta < -Math.PI) delta += Math.PI * 2
  return current + delta * amount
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

export class Office3D {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)
  private readonly overlay: SVGSVGElement
  private readonly people = {} as Record<AgentId, Person>
  private readonly desks = {} as Record<AgentId, AgentDesk>
  private readonly resizeObserver: ResizeObserver
  private readonly target = new THREE.Vector3(WIDTH / 2, 0.4, DEPTH / 2)
  /** Ângulo isométrico da pixel art (2 pixels para o lado, 1 para baixo). */
  private readonly direction = new THREE.Vector3(1, Math.SQRT2 * Math.tan(Math.PI / 6), 1).normalize()
  private width = 1
  private height = 1
  /** Tamanho do quadro (unidades da câmera) com zoom 1 e o centro do escritório nele. */
  private frame = { width: 1, height: 1, cx: 0, cy: 0 }
  private pan = { x: 0, y: 0 }
  private drag: { x: number; y: number; pan: { x: number; y: number } } | null = null
  private activity: number[] = []
  private lastSample = -1
  zoom = START_ZOOM
  onZoomChange: ((zoom: number) => void) | null = null

  constructor(
    private readonly container: HTMLElement,
    private readonly options: { wheelNeedsCtrl: boolean },
  ) {
    // Sem suavizar: a cena sai em baixa resolução e é ampliada com pixels aparentes.
    this.renderer = new THREE.WebGLRenderer({ antialias: false })
    this.renderer.setPixelRatio(1)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.BasicShadowMap
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.style.imageRendering = 'pixelated'
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.renderer.domElement.style.touchAction = 'none'
    container.appendChild(this.renderer.domElement)

    this.overlay = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    this.overlay.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none')
    container.appendChild(this.overlay)

    this.scene.background = new THREE.Color('#262b40')
    this.scene.add(new THREE.HemisphereLight('#e6eeff', '#2a2f45', 0.9))
    this.scene.add(new THREE.AmbientLight('#ffffff', 0.35))
    const sun = new THREE.DirectionalLight('#fff1dc', 1.9)
    sun.position.set(WIDTH / 2 - 6, 22, DEPTH / 2 + 14)
    sun.target.position.set(WIDTH / 2, 0, DEPTH / 2)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.camera.left = -18
    sun.shadow.camera.right = 18
    sun.shadow.camera.top = 14
    sun.shadow.camera.bottom = -14
    sun.shadow.camera.near = 1
    sun.shadow.camera.far = 60
    sun.shadow.bias = -0.0008
    sun.shadow.normalBias = 0.02
    this.scene.add(sun, sun.target)

    const office = new THREE.Group()
    buildStatic(office)
    for (const id of Object.keys(AGENTS) as AgentId[]) {
      this.desks[id] = buildAgentDesk(office, id)
      this.people[id] = buildPerson(id)
      office.add(this.people[id].root)
    }
    this.scene.add(office)

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.resize()

    const canvas = this.renderer.domElement
    canvas.addEventListener('wheel', this.onWheel, { passive: false })
    canvas.addEventListener('dblclick', this.onDoubleClick)
    canvas.addEventListener('pointerdown', this.onPointerDown)
    canvas.addEventListener('pointermove', this.onPointerMove)
    canvas.addEventListener('pointerup', this.onPointerUp)
    canvas.addEventListener('pointercancel', this.onPointerUp)
  }

  dispose() {
    this.resizeObserver.disconnect()
    const canvas = this.renderer.domElement
    canvas.removeEventListener('wheel', this.onWheel)
    canvas.removeEventListener('dblclick', this.onDoubleClick)
    canvas.removeEventListener('pointerdown', this.onPointerDown)
    canvas.removeEventListener('pointermove', this.onPointerMove)
    canvas.removeEventListener('pointerup', this.onPointerUp)
    canvas.removeEventListener('pointercancel', this.onPointerUp)
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        if (object.geometry !== unitBox) object.geometry.dispose()
        const list = Array.isArray(object.material) ? object.material : [object.material]
        list.forEach((material) => {
          if (![...materials.values()].includes(material)) material.dispose()
        })
      }
    })
    this.renderer.dispose()
    canvas.remove()
    this.overlay.remove()
  }

  /** Câmera isométrica que mostra o escritório inteiro com zoom 1. */
  private resize() {
    this.width = Math.max(1, this.container.clientWidth)
    this.height = Math.max(1, this.container.clientHeight)
    this.renderer.setSize(Math.ceil(this.width / PIXEL), Math.ceil(this.height / PIXEL), false)
    this.overlay.setAttribute('viewBox', `0 0 ${this.width} ${this.height}`)

    this.camera.position.copy(this.target).addScaledVector(this.direction, 60)
    this.camera.lookAt(this.target)
    this.camera.updateMatrixWorld()
    const inverse = this.camera.matrixWorldInverse
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const x of [-0.2, WIDTH]) {
      for (const y of [-0.2, DEPTH]) {
        for (const z of [-0.35, 2.6]) {
          const point = new THREE.Vector3(x, z, y).applyMatrix4(inverse)
          minX = Math.min(minX, point.x)
          maxX = Math.max(maxX, point.x)
          minY = Math.min(minY, point.y)
          maxY = Math.max(maxY, point.y)
        }
      }
    }
    const aspect = this.width / this.height
    let frameWidth = (maxX - minX) * 1.03
    let frameHeight = (maxY - minY) * 1.06
    if (frameWidth / frameHeight > aspect) frameHeight = frameWidth / aspect
    else frameWidth = frameHeight * aspect
    this.frame = { width: frameWidth, height: frameHeight, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 }
    this.applyCamera()
  }

  private applyCamera() {
    const limitX = (this.frame.width / 2) * (1 - 1 / this.zoom)
    const limitY = (this.frame.height / 2) * (1 - 1 / this.zoom)
    this.pan.x = Math.min(limitX, Math.max(-limitX, this.pan.x))
    this.pan.y = Math.min(limitY, Math.max(-limitY, this.pan.y))
    const { width, height, cx, cy } = this.frame
    this.camera.left = cx + this.pan.x - width / 2
    this.camera.right = cx + this.pan.x + width / 2
    this.camera.top = cy + this.pan.y + height / 2
    this.camera.bottom = cy + this.pan.y - height / 2
    this.camera.zoom = this.zoom
    this.camera.updateProjectionMatrix()
  }

  zoomBy(factor: number, clientX?: number, clientY?: number) {
    const before = this.zoom
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, before * factor))
    if (zoom === before) return
    if (clientX !== undefined && clientY !== undefined) {
      // Aproxima mantendo o ponto do mouse no mesmo lugar da tela.
      const rect = this.renderer.domElement.getBoundingClientRect()
      const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1
      const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2
      this.pan.x += ((ndcX * this.frame.width) / 2) * (1 / before - 1 / zoom)
      this.pan.y += ((ndcY * this.frame.height) / 2) * (1 / before - 1 / zoom)
    }
    this.zoom = zoom
    this.applyCamera()
    this.onZoomChange?.(zoom)
  }

  /** Ver o escritório inteiro. */
  reset() {
    this.zoom = 1
    this.pan = { x: 0, y: 0 }
    this.applyCamera()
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
    this.drag = { x: event.clientX, y: event.clientY, pan: { ...this.pan } }
    this.renderer.domElement.setPointerCapture(event.pointerId)
    this.renderer.domElement.style.cursor = 'grabbing'
  }

  private onPointerMove = (event: PointerEvent) => {
    const start = this.drag
    if (!start) return
    const perPixel = this.frame.width / this.zoom / this.width
    this.pan.x = start.pan.x - (event.clientX - start.x) * perPixel
    this.pan.y = start.pan.y + (event.clientY - start.y) * perPixel
    this.applyCamera()
  }

  private onPointerUp = () => {
    this.drag = null
    this.renderer.domElement.style.cursor = this.zoom > 1.001 ? 'grab' : ''
  }

  /** Ponto do escritório (ladrilhos e altura) na tela, em pixels. */
  private toScreen(x: number, y: number, z: number): [number, number] {
    const point = new THREE.Vector3(x, z, y).project(this.camera)
    return [((point.x + 1) / 2) * this.width, ((1 - point.y) / 2) * this.height]
  }

  render(sims: Record<AgentId, AgentSim>, targets: Record<AgentId, AgentTarget>, papers: Record<AgentId, number>, time: number) {
    for (const id of Object.keys(AGENTS) as AgentId[]) {
      this.updatePerson(id, sims[id], targets[id], time)
      const desk = this.desks[id]
      const sim = sims[id]
      const seated = sim.path.length === 0 && distance(sim.pos, seatOf(id)) < 0.05
      const on = seated && targets[id].mood === 'working'
      desk.screen.color.set(on ? AGENTS[id].color : COLORS.screenOff)
      desk.screen.emissive.set(on ? AGENTS[id].color : '#000000')
      desk.screen.emissiveIntensity = on ? 0.7 + 0.25 * Math.sin(time * 5 + AGENTS[id].desk[0]) : 0
      desk.papers.forEach((sheet, index) => {
        sheet.visible = index < papers[id]
      })
    }
    this.renderer.render(this.scene, this.camera)
    this.overlay.innerHTML = this.overlayMarkup(sims, targets, time)
  }

  private updatePerson(id: AgentId, sim: AgentSim, target: AgentTarget, time: number) {
    const person = this.people[id]
    const info = AGENTS[id]
    const walking = sim.path.length > 0 && sim.waiting <= 0
    const atSeat = distance(sim.pos, seatOf(id)) < 0.05
    const atSofa = distance(sim.pos, info.sofa) < 0.05
    const seated = !walking && (atSeat || atSofa)
    const typing = seated && atSeat && target.mood === 'working'

    // Para onde olha: o caminho, o monitor, a frente do sofá ou a roda do café.
    let heading = person.heading
    const next = sim.path[0]?.to
    if (walking && next && distance(sim.pos, next) > 0.01) heading = angleTo(sim.pos, next)
    else if (atSeat) heading = Math.PI
    else if (atSofa) heading = 0
    else if (sim.onBreak && sim.cup) heading = angleTo(sim.pos, COPA_TABLE)
    person.heading = lerpAngle(person.heading, heading, walking ? 0.25 : 0.15)

    const swing = walking ? Math.sin(time * 12) * 0.55 : 0
    const bob = walking ? Math.abs(Math.sin(time * 12)) * 0.04 : 0
    person.root.position.set(sim.pos[0], 0, sim.pos[1])
    person.root.rotation.y = person.heading
    person.body.position.y = bob
    person.body.position.z = seated ? -0.05 : 0

    person.legs[0].rotation.x = seated ? -Math.PI / 2 : swing
    person.legs[1].rotation.x = seated ? -Math.PI / 2 : -swing
    person.legs.forEach((leg) => {
      leg.position.y = seated ? 0.4 : 0.34
    })
    const typingArm = typing ? -1.05 + Math.sin(time * 16) * 0.12 : 0
    person.arms[0].rotation.x = typing ? typingArm : -swing * 0.8
    person.arms[1].rotation.x = typing ? -1.05 - Math.sin(time * 16) * 0.12 : sim.cup ? -0.9 : swing * 0.8
    person.cup.visible = sim.cup
    person.paper.visible = sim.carrying
    if (sim.carrying) {
      person.arms[0].rotation.x = -1.1
      person.arms[1].rotation.x = -1.1
    }

    if (person.light) {
      const color = target.mood === 'error' ? '#E24B4A' : target.mood === 'working' ? '#97C459' : '#888780'
      person.light.color.set(color)
      person.light.emissive.set(color)
    }
    const fade = target.mood === 'off'
    for (const material of person.materials) {
      material.transparent = fade
      material.opacity = fade ? 0.45 : 1
    }
  }

  private overlayMarkup(sims: Record<AgentId, AgentSim>, targets: Record<AgentId, AgentTarget>, time: number) {
    const ids = Object.keys(AGENTS) as AgentId[]
    const scale = Math.min(1.25, Math.max(0.75, Math.sqrt(this.zoom) * Math.min(1, this.width / 960) * 1.05))
    const char = 6.05 * scale
    const height = TAG_HEIGHT * scale

    const titles = ids.map((id) => `${AGENTS[id].name.toUpperCase()}: ${sims[id].onBreak ? 'NO CAFÉ' : MOOD_LABEL[targets[id].mood]}`)
    const subs = ids.map((id) => tagText(sims[id], targets[id]))
    const boxes = layoutTags(
      ids.map((id, index): TagBox => {
        const [sx, sy] = this.toScreen(sims[id].pos[0], sims[id].pos[1], 1.65)
        const width = Math.max(titles[index].length * char + 16, (subs[index].length + 2) * char * 0.9 + 16)
        const left = Math.min(Math.max(sx - width / 2, 4), this.width - width - 4)
        // layoutTags usa a altura padrão; com a escala, a conta de colisão fica igual.
        return { left: left / scale, top: (sy - height - 8) / scale, width: width / scale, anchorX: sx / scale, anchorY: sy / scale }
      }),
    ).map((box) => ({ ...box, left: box.left * scale, top: box.top * scale, width: box.width * scale, anchorX: box.anchorX * scale, anchorY: box.anchorY * scale }))

    let markup = ''

    for (const [name, x, y] of ROOMS) {
      const [sx, sy] = this.toScreen(x, y, 1.05)
      if (sx < -40 || sy < -20 || sx > this.width + 40 || sy > this.height + 20) continue
      const width = (name.length * 7 + 18) * scale
      markup +=
        `<g transform="translate(${sx.toFixed(1)} ${sy.toFixed(1)}) scale(${scale.toFixed(2)})" font-family="${MONO}" font-weight="700">` +
        `<rect x="${(-width / scale / 2).toFixed(1)}" y="-10" width="${(width / scale).toFixed(1)}" height="18" fill="#1b1f2b" stroke="#5b6478" opacity=".92"/>` +
        `<text text-anchor="middle" y="3" font-size="10.5" fill="#dfe6f2" letter-spacing="1">${escapeXml(name)}</text></g>`
    }

    ids.forEach((id, index) => {
      const box = boxes[index]
      const mood = targets[id].mood
      const green = mood === 'error' ? '#ff6b6b' : mood === 'working' ? TERMINAL_GREEN : '#a9b3a9'
      const sub = subs[index]
      const tagHeight = sub ? height : 18 * scale
      const top = sub ? box.top : box.top + height - tagHeight
      const raised = box.top < box.anchorY - height - 8 - 1
      markup += raised
        ? `<line x1="${box.anchorX.toFixed(1)}" y1="${(box.top + height).toFixed(1)}" x2="${box.anchorX.toFixed(1)}" y2="${(box.anchorY - 2).toFixed(1)}" stroke="${green}" stroke-width="1" stroke-dasharray="2 2"/>`
        : `<polygon points="${(box.anchorX - 5).toFixed(1)},${(box.top + height).toFixed(1)} ${(box.anchorX + 5).toFixed(1)},${(box.top + height).toFixed(1)} ${box.anchorX.toFixed(1)},${(box.top + height + 6).toFixed(1)}" fill="${TERMINAL_BG}" stroke="${green}"/>`
      markup +=
        `<g transform="translate(${box.left.toFixed(1)} ${top.toFixed(1)})" font-family="${MONO}" font-weight="700">` +
        `<rect width="${box.width.toFixed(1)}" height="${tagHeight.toFixed(1)}" fill="${TERMINAL_BG}" stroke="${green}" stroke-width="1.5" opacity=".95"/>` +
        `<text x="${(box.width / 2).toFixed(1)}" y="${(13 * scale).toFixed(1)}" text-anchor="middle" font-size="${(10 * scale).toFixed(1)}" fill="${green}">${escapeXml(titles[index])}</text>` +
        (sub
          ? `<text x="${(box.width / 2).toFixed(1)}" y="${(26 * scale).toFixed(1)}" text-anchor="middle" font-size="${(9 * scale).toFixed(1)}" fill="${green}" opacity=".85">(${escapeXml(sub.toUpperCase())})</text>`
          : '') +
        `</g>`
    })

    // Log e painel só quando há espaço (no celular, ficam de fora).
    if (this.width >= 720) markup += this.terminal(targets, time) + this.controlPanel(targets, time)
    return markup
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
