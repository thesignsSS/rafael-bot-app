import type { CaixaRobotLiveView, CaixaRobotMachine } from './caixaRegistrationApi'

/** Situação de um computador na lista "Em qual computador entrar?". */
export function describeMachine(machine: CaixaRobotMachine): string {
  if (!machine.online) return 'Desligado'
  if (machine.busy) return 'Cadastrando'
  const where = machine.operator ? `Logado como ${machine.operator}` : 'Ligado, sem login'
  return machine.active || !machine.operator ? where : `${where}, em espera`
}

/** Nome do arquivo de instalação, sem acento nem símbolo que atrapalhe no Windows. */
export function installerFileName(machineName: string): string {
  const clean = machineName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `Instalar-Robo-CAIXA${clean ? `-${clean}` : ''}.bat`
}

/** Frase do alto da janela, conforme o computador em uso. */
export function describeLive(live: CaixaRobotLiveView | null): string {
  if (!live) return 'Conectando…'
  const name = live.machine?.name
  if (live.waitingFor) return `Esperando ${live.waitingFor} terminar e fechar a sessão da Caixa. Pode levar alguns minutos.`
  if (!live.robotConnected) return name ? `${name} está desligado: ligue o robô nele ou escolha outro.` : 'Robô desligado: ligue o robô no computador dele.'
  const where = name ? ` em ${name}` : ''
  if (live.busy) return `O robô está cadastrando${where}; espere terminar para mexer na tela.`
  if (live.operator) return `Logado no CAIXA Aqui${where} como ${live.operator}.`
  return `Sem sessão${where}: clique nos campos da tela e entre com o seu operador.`
}

/** Final da versão (código da atualização), para comparar os computadores. */
export function machineVersion(machine: CaixaRobotMachine): string | null {
  return machine.version?.split('+')[1] ?? null
}

/** Os ligados estão com versões diferentes? (algum ainda vai se atualizar) */
export function hasOutdatedMachine(machines: CaixaRobotMachine[]): boolean {
  const versions = new Set(machines.filter((item) => item.online).map((item) => machineVersion(item) ?? ''))
  return versions.size > 1
}
