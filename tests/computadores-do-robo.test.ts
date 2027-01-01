import { describe, expect, it } from 'vitest'
import type { CaixaRobotLiveView, CaixaRobotMachine } from '../src/pages/propostas/lib/caixaRegistrationApi'
import { describeLive, describeMachine, hasOutdatedMachine, installerFileName } from '../src/pages/propostas/lib/robotMachines'

const machine = (over: Partial<CaixaRobotMachine> = {}): CaixaRobotMachine => ({
  id: 'a', name: 'PC-A', active: false, online: true, state: 'logged_out', busy: false, operator: null, version: '0.1.0+abc1234', lastSeenAt: null, ...over,
})
const live = (over: Partial<CaixaRobotLiveView> = {}): CaixaRobotLiveView => ({
  frame: null, operator: null, robotConnected: true, busy: false, machine: { id: 'a', name: 'PC-A' }, waitingFor: null, machines: [], ...over,
})

describe('computadores do robô', () => {
  it('diz a situação de cada computador', () => {
    expect(describeMachine(machine({ online: false, operator: 'ANA' }))).toBe('Desligado')
    expect(describeMachine(machine({ busy: true }))).toBe('Cadastrando')
    expect(describeMachine(machine())).toBe('Ligado, sem login')
    expect(describeMachine(machine({ active: true, operator: 'ANA' }))).toBe('Logado como ANA')
    expect(describeMachine(machine({ operator: 'ANA' }))).toBe('Logado como ANA, em espera')
  })

  it('a frase do alto diz em qual computador e se está esperando o outro', () => {
    expect(describeLive(live({ waitingFor: 'PC-B', busy: true }))).toMatch(/Esperando PC-B terminar/)
    expect(describeLive(live({ robotConnected: false }))).toMatch(/PC-A está desligado/)
    expect(describeLive(live({ operator: 'ANA' }))).toBe('Logado no CAIXA Aqui em PC-A como ANA.')
  })

  it('servidor antigo (sem computadores) continua com as frases de sempre', () => {
    const old = { frame: null, operator: null, robotConnected: true, busy: false }
    expect(describeLive(old)).toBe('Sem sessão: clique nos campos da tela e entre com o seu operador.')
    expect(describeLive({ ...old, robotConnected: false })).toBe('Robô desligado: ligue o robô no computador dele.')
  })

  it('o arquivo do instalador leva o nome do computador, sem acento nem símbolo', () => {
    expect(installerFileName('PC da Recepção & Cia (2)')).toBe('Instalar-Robo-CAIXA-PC-da-Recepcao-Cia-2.bat')
    expect(installerFileName('***')).toBe('Instalar-Robo-CAIXA.bat')
  })

  it('avisa só quando dois ligados têm versões diferentes', () => {
    const other = machine({ id: 'b', version: '0.1.0+def5678' })
    expect(hasOutdatedMachine([machine(), other])).toBe(true)
    expect(hasOutdatedMachine([machine(), { ...other, online: false }])).toBe(false)
    expect(hasOutdatedMachine([machine(), machine({ id: 'b' })])).toBe(false)
  })
})
