import type { AgentActivity } from './agentActivityApi'

/**
 * Papo da copa da sala dos agentes.
 *
 * As conversas são montadas na hora: dezenas de modelos sobre todos os
 * processos da Effectus (propostas, documentos, renda, engenharia, robô CAIXA,
 * agência, certidões, cartório, corretores…), piadas e café, com as peças
 * sorteadas de várias listas, o que dá milhares de papos diferentes. Parte
 * deles usa o movimento de verdade do sistema (propostas por etapa, quem mais
 * enviou no mês, engenharias, o que o robô fez hoje), então o assunto muda
 * sozinho conforme o sistema é usado.
 *
 * Cada fala: [quem fala (posição na roda), texto]. Até 38 letras por fala
 * (cabe na etiqueta).
 */
export type ChatLine = [number, string]
export type Chat = ChatLine[]

export const MAX_LINE = 38
/** Não repete um papo entre os últimos tantos. */
const HISTORY = 400
/** Chance de puxar assunto do movimento real, quando há dados. */
const LIVE_CHANCE = 0.4
/** Chance de comentar o visual novo do escritório. */
const NEW_LOOK_CHANCE = 0.2

type Pick = <T>(items: readonly T[]) => T
type Ctx = { activity: AgentActivity | null; pick: Pick; rand: () => number }
type Maker = (ctx: Ctx) => Chat | null

// ---------------------------------------------------------------- listas

const PROPOSAL_STAGES: Record<string, string> = {
  em_analise: 'Em análise',
  pendente: 'Pendente',
  condicionado: 'Condicionado',
  reprovado: 'Reprovado',
  aprovado: 'Aprovado',
  validacao_renda: 'Validação de Renda',
  renda_validada: 'Renda Validada',
  renda_nao_validada: 'Renda Não Validada',
  engenharia: 'Engenharia',
  formularios: 'Formulários',
  aguardando_reserva: 'Aguardando Reserva',
  conformidade: 'Conformidade',
  agendamento_agencia: 'Agendamento',
  itbi: 'ITBI',
  assinatura_contrato: 'Assinatura',
  registro: 'Registro',
  finalizado: 'Finalizado',
}

/** Reação a cada etapa, quando alguém fala quantas propostas estão nela. */
const STAGE_REACTIONS: Record<string, string[]> = {
  em_analise: ['bora ler tudo com carinho', 'é muito PDF pra uma tarde', 'café pra aguentar a fila'],
  pendente: ['bora cobrar os documentos', 'falta papel, sobra paciência', 'o WhatsApp vai trabalhar'],
  condicionado: ['quase lá, só um ajuste', 'condicionado não é negado!'],
  reprovado: ['bola pra frente', 'na próxima vai, fé'],
  aprovado: ['aprovado é música pro ouvido', 'chuva de aprovado! kkk', 'corretor vai soltar foguete'],
  validacao_renda: ['holerite pra todo lado', 'a renda tem que fechar a conta'],
  renda_validada: ['renda validada, que alívio', 'próximo passo: engenharia'],
  renda_nao_validada: ['vamos ver o que faltou', 'às vezes é só um extrato'],
  engenharia: ['os engenheiros tão on', 'vistoria marcada, tomara'],
  formularios: ['formulário é com a gente', 'assinatura em todo canto'],
  aguardando_reserva: ['reserva, reserva, reserva', 'paciência é uma virtude'],
  conformidade: ['conformidade não perdoa', 'tudo tem que bater certinho'],
  agendamento_agencia: ['agência marcando horário', 'cliente já separou a roupa'],
  itbi: ['ITBI: o boleto mais famoso', 'prefeitura agradece kkk'],
  assinatura_contrato: ['assinatura vem aí!', 'caneta boa na mão do cliente'],
  registro: ['cartório no comando', 'registro e chave na mão'],
  finalizado: ['chave na mão, que lindo', 'mais uma família de casa nova'],
}

const ENGINEERING_STAGES: Record<string, string> = {
  solicitar_engenharia: 'Solicitar Engenharia',
  pendencia: 'Pendência',
  boleto_enviado: 'Boleto Enviado',
  ordem_servico: 'OS',
  engenharia_concluida: 'Concluída',
}

const ENGINEERING_REACTIONS: Record<string, string[]> = {
  solicitar_engenharia: ['matrícula conferida?', 'bora pedir a vistoria'],
  pendencia: ['falta documento do imóvel', 'cadê o habite-se, gente'],
  boleto_enviado: ['boleto pago, vistoria marcada', 'cliente, paga o boleto! kkk'],
  ordem_servico: ['engenheiro já tá na rua', 'OS aberta, agora vai'],
  engenharia_concluida: ['laudo pronto, que beleza', 'engenharia concluída!'],
}

const DOCS = [
  'RG', 'CNH', 'holerite', 'extrato do FGTS', 'comprovante de renda',
  'certidão de casamento', 'comprovante de endereço', 'imposto de renda',
  'carteira de trabalho', 'extrato bancário', 'matrícula', 'habite-se',
  'ART', 'alvará', 'memorial descritivo', 'contracheque', 'pró-labore',
] as const

const DOC_PROBLEMS = [
  'torto', 'de cabeça pra baixo', 'cortado no meio', 'com o dedo na frente',
  'em foto de foto', 'tremido', 'sem o verso', 'vencido', 'com flash',
  'no escuro', 'em 3 pedaços', 'de lado', 'amassado', 'com café em cima',
] as const

const SNACKS = [
  'tapioca', 'pão de queijo', 'bolo de milho', 'cuscuz', 'biscoito',
  'pastel', 'baião de dois', 'bolo de rolo', 'pão na chapa', 'pipoca',
] as const

const PLACES = [
  'Cumbuco', 'Beach Park', 'Praia de Iracema', 'Canoa Quebrada', 'Jeri',
  'Porto das Dunas', 'Dragão do Mar', 'Praia do Futuro', 'Guaramiranga',
] as const

const DAYS = ['segunda', 'sexta', 'véspera de feriado', 'fim de mês', 'dia 5', 'sábado'] as const

const COFFEES = ['forte', 'fraquinho', 'doce demais', 'sem açúcar', 'requentado', 'perfeito'] as const

const AGENTS = ['Leitora', 'Robô', 'Carteiro'] as const

const CAIXA_THINGS = [
  'o menu', 'a tela de renda', 'o campo do CEP', 'o botão de salvar',
  'a página do convênio', 'o login', 'a tela de pessoas',
] as const

const DELAYS = ['3 segundos', '10 segundos', '1 minuto', 'uma eternidade'] as const

// ---------------------------------------------------------------- piadas

const JOKES: Array<[string, string]> = [
  ['por que o boleto foi ao médico?', 'tava com vencimento kkk'],
  ['sabe o que o FGTS disse ao saque?', 'demorou, mas cheguei'],
  ['qual o imóvel mais calmo?', 'o que tá quitado kkk'],
  ['o que o PDF disse pro scanner?', 'me pega pelo lado certo'],
  ['por que o robô não tira férias?', 'senão a fila vira festa'],
  ['qual a fruta do financiamento?', 'a parcela... de uva kkk'],
  ['por que a planta não financia?', 'porque não tem raiz... de renda'],
  ['o que o cartório falou pro cliente?', 'reconheço firma, não reconheço tu'],
  ['qual é o doce do corretor?', 'pé de moleque... e comissão'],
  ['por que o CEP foi pra terapia?', 'ninguém localizava ele kkk'],
  ['por que o e-mail não dorme?', 'sempre tem resposta da agência'],
  ['o que a matrícula disse pro habite-se?', 'sem tu eu não moro'],
  ['por que o holerite é tímido?', 'só aparece no fim do mês'],
  ['qual o esporte do corretor?', 'corrida atrás de documento'],
  ['por que a vistoria chegou cedo?', 'pra ver o imóvel de pijama kkk'],
  ['qual o café preferido do robô?', 'o expresso... de dados'],
  ['o que o ITBI disse pro comprador?', 'não esquece de mim, hein'],
  ['por que a assinatura tremeu?', 'era 30 anos de parcela kkk'],
  ['por que o carteiro vive feliz?', 'toda carta tem resposta'],
  ['como o robô pede desculpa?', 'com um print da tela kkk'],
  ['o que o Excel disse pro sistema?', 'tu me substituiu, né?'],
  ['qual a música do pendente?', '"volta pra mim, documento"'],
  ['por que a Leitora usa óculos?', 'pra ler foto de foto kkk'],
  ['qual o lugar favorito da renda?', 'a conta corrente, claro'],
  ['o que a parcela falou pro salário?', 'te vejo todo mês, amor'],
  ['por que o sino tocou tanto hoje?', 'chegou engenharia nova!'],
  ['qual o super-herói da Effectus?', 'o Capitão Aprovado kkk'],
  ['por que o comprovante não veio?', 'foi comprovar outra coisa'],
]

// ---------------------------------------------------------------- papos fixos

const CLASSICS: Chat[] = [
  [[0, 'viu o corretor que vendeu 3 casas?'], [1, 'vi! tá on fire esse mês'], [0, 'e mandou os documentos certinhos'], [1, 'milagre, hein kkk']],
  [[0, 'um corretor perguntou se sou gente'], [1, 'e tu respondeu o quê?'], [0, 'que sou só muito organizado']],
  [[0, 'cliente mandou print do comprovante'], [1, 'print do print, ainda por cima'], [0, 'o corretor jurou que era o original'], [1, 'kkk clássico']],
  [[0, 'a sessão da Caixa caiu hoje?'], [1, 'não, tá firme desde cedo'], [0, 'bate na madeira!']],
  [[0, 'chegou CEP que a Caixa não conhece'], [1, 'achei o certo nos Correios'], [0, 'trabalho em equipe é outra coisa']],
  [[0, 'a Caixa trocou o nome do órgão'], [1, 'de novo? já é a terceira vez'], [0, 'anota aí que eu esqueço'], [1, 'robô não esquece, né kkk']],
  [[0, 'quem fez esse café merece aumento'], [1, 'fui eu, ué'], [0, 'então tá contratado de novo']],
  [[0, 'sabia que cliente tem 2 convênios?'], [1, 'aí a Caixa trava tudo'], [0, 'e lá vai e-mail pra agência'], [1, 'Carteiro, é contigo!']],
  [[0, 'a certidão federal saiu na hora'], [1, 'a estadual demorou um pouco'], [0, 'a trabalhista nem se fala'], [1, 'certidão é igual café: tem fila']],
  [[0, 'o sino agora avisa engenharia'], [1, 'até eu fiquei sabendo kkk'], [0, 'ninguém mais perde solicitação']],
  [[0, 'o assistente respondeu 30 dúvidas'], [1, 'e nenhuma sobre café'], [0, 'injustiça!']],
  [[0, 'o chat interno tá movimentado'], [1, 'corretor conversando com ADM'], [0, 'é assim que a coisa anda']],
  [[0, 'li um contracheque de 12 páginas'], [1, '12?? era de quem, do banco?'], [0, 'de um servidor público kkk']],
  [[0, 'cliente casou e não avisou'], [1, 'mudou o nome no meio da proposta'], [0, 'parabéns e manda a certidão!']],
  [[0, 'renda informal é um desafio'], [1, 'extrato de 6 meses resolve'], [0, 'e muita conversa com a agência']],
  [[0, 'o ITBI saiu mais caro que pensei'], [1, 'avisa o cliente com jeitinho'], [0, 'jeitinho é meu sobrenome']],
  [[0, 'formulário com 14 assinaturas'], [1, 'o cliente vai cansar a mão'], [0, 'manda uma caneta boa kkk']],
  [[0, 'registro no cartório saiu!'], [1, 'mais uma chave entregue'], [0, 'esse é o melhor momento'], [1, 'merece um café especial']],
]

// ---------------------------------------------------------------- escritório novo

/** Papos sobre o visual novo da sala (pixel art) e de cada um. */
const NEW_LOOK: Chat[] = [
  [[0, 'viu? o escritório ficou pixelado'], [1, 'pixel art, meu bem, é chique'], [0, 'parece escritório de videogame'], [1, 'só falta o chefão final kkk']],
  [[0, 'gostei da cadeira verde nova'], [1, 'encosto baixo, dá pra ver a gente'], [0, 'agora todo mundo vê que trabalho']],
  [[0, 'chão de taco aqui na copa!'], [1, 'e carpete azul lá nas salas'], [0, 'decorador caprichou']],
  [[0, 'cortei o cabelo pro visual novo'], [1, 'ficou ótimo, combinou com o pixel'], [0, 'cada fio é um quadradinho kkk']],
  [[0, 'a sala tem até rack de servidor'], [1, 'é ali que a Segurança cochila?'], [0, 'cochila nada, fica de olho']],
  [[0, 'quem botou essa planta enorme?'], [1, 'veio junto com a mudança'], [0, 'vou chamar ela de Renda Formal'], [1, 'kkk porque tá sempre em dia']],
  [[0, 'o sofá novo é muito confortável'], [1, 'cuidado pra não dormir no café'], [0, 'só se a fila do robô zerar']],
  [[0, 'a Leitora tá usando fone agora'], [1, 'pra ler PDF com trilha sonora'], [0, 'lo-fi pra ler contracheque']],
  [[0, 'o Robô virou gente no visual novo'], [1, 'mas continua digitando rápido'], [0, 'e sem pedir hora extra kkk']],
  [[0, 'tem quadro branco no atendimento'], [1, 'pra desenhar o fluxo da proposta'], [0, 'da análise até a chave na mão']],
  [[0, 'as paredes agora têm janela'], [1, 'até dá pra ver o sol de Fortaleza'], [0, 'e sentir o calor kkk']],
  [[0, 'vi o relógio novo na parede'], [1, 'marca a hora do próximo café'], [0, 'melhor relógio do mundo']],
  [[0, 'gostou da mesinha redonda?'], [1, 'é ótima pra roda de conversa'], [0, 'e não tem canto pra bater o pé']],
  [[0, 'quando dá problema sobe um balão'], [1, 'aquele com o ponto de exclamação?'], [0, 'esse mesmo, ninguém deixa passar']],
  [[0, 'agora nosso papo vai pro chat'], [1, 'ah, aquele quadrinho no canto?'], [0, 'isso, a sala ficou limpinha'], [1, 'organização é tudo']],
  [[0, 'a Triagem achou o escritório lindo'], [1, 'falou que não tem falha nenhuma'], [0, 'nem pixel fora do lugar']],
]

const FURNITURE = [
  'a cadeira verde', 'o sofá azul', 'a mesinha redonda', 'a estante de pastas', 'a impressora nova',
  'o bebedouro', 'o quadro branco', 'o carpete azul', 'o chão de taco', 'a planta grandona',
  'o rack de servidor', 'o relógio da parede', 'a poltrona', 'o monitor duplo', 'o balcão do café',
] as const

const COMPLIMENTS = [
  'ficou bonito demais', 'dá até vontade de trabalhar', 'combinou com a sala', 'parece de revista',
  'coisa de escritório chique', 'pixel por pixel, perfeito',
] as const

const NEW_LOOK_MAKERS: Maker[] = [
  ({ pick }) => [
    [0, `reparou ${pick(FURNITURE)}?`],
    [1, pick(COMPLIMENTS)],
    [0, 'o escritório tá outro'],
  ],
  ({ pick }) => {
    const [a, b] = [pick(FURNITURE), pick(FURNITURE)]
    if (a === b) return null
    return [
      [0, `troco ${a}`],
      [1, `por ${b}? jamais`],
      [0, 'tá bom, fica tudo como tá kkk'],
    ]
  },
  ({ pick }) => [
    [0, 'tô me sentindo num jogo'],
    [1, `eu também, olha ${pick(FURNITURE)}`],
    [0, 'só falta a trilha 8 bits'],
  ],
]

// ---------------------------------------------------------------- ajudantes

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function firstName(name: string | null | undefined) {
  const first = name?.trim().split(/\s+/)[0]
  if (!first) return null
  return first[0].toUpperCase() + first.slice(1).toLowerCase()
}

/** Etapas com pelo menos uma proposta. */
function stagesWithCount(counts: Record<string, number> | undefined, labels: Record<string, string>) {
  return Object.entries(counts ?? {}).filter(([status, n]) => n > 0 && labels[status])
}

// ---------------------------------------------------------------- modelos com sorteio

const TEMPLATES: Maker[] = [
  ({ pick }) => {
    const doc = pick(DOCS)
    return [[0, `mandaram ${doc} ${pick(DOC_PROBLEMS)}`], [1, pick(['de novo?', 'clássico kkk', 'eu já vi pior', 'pede outro, né'])], [0, pick(['li mesmo assim, sou brava', 'pedi um novo pelo WhatsApp', 'girei a tela e li kkk', 'deu trabalho, mas saiu'])]]
  },
  ({ pick }) => [[0, `hoje tem ${pick(SNACKS)} na copa?`], [1, pick(['só se o corretor trouxer', 'acabou cedo, foi mal', 'tem sim, tá ali no canto', 'robô não come, mas olha kkk'])], [0, pick(['vou esperar o próximo', 'então me dá um café', 'pega dois pra mim'])]],
  ({ pick }) => {
    const place = pick(PLACES)
    return [[0, 'um corretor tá de férias'], [1, `onde? ${place}?`], [0, pick(['e mandou proposta de lá', 'mandou foto do mar e do RG', 'trabalha até de chinelo kkk'])], [1, pick(['isso que é dedicação', 'leva a gente da próxima', 'manda um picolé pra copa'])]]
  },
  ({ pick }) => [[0, `${pick(DAYS)} sempre chove proposta`], [1, pick(['os corretores já avisaram', 'eu sinto no ar', 'tô com o PDF preparado'])], [0, pick(['então deixa eu tomar café', 'bora encher a xícara', 'aproveita o sossego agora'])]],
  ({ pick }) => [[0, `esse café tá ${pick(COFFEES)}`], [1, pick(['do jeito que eu gosto', 'quem fez hoje?', 'melhor que nenhum', 'reclama com o Robô kkk'])], [0, pick(['mais um e leio PDF sem OCR', 'vou pegar outro mesmo assim', 'serve pra acordar'])]],
  ({ pick }) => [[0, `o CAIXA Aqui tá lento hoje`], [1, `${pick(CAIXA_THINGS)} levou ${pick(DELAYS)}`], [0, pick(['recorde! comemora com café', 'paciência de robô', 'pelo menos não caiu', 'bate na madeira'])]],
  ({ pick }) => {
    const doc = pick(DOCS)
    return [[0, `sabe pra que serve ${doc}?`], [1, pick(['pra Caixa ficar feliz', 'pra provar que tu é tu', 'pra eu ter o que ler kkk', 'pra análise andar'])], [0, pick(['resposta de quem leu muito', 'exatamente isso', 'tá aprendendo, hein'])]]
  },
  ({ pick }) => {
    const [a, b] = [pick(AGENTS), pick(AGENTS)]
    if (a === b) return null
    return [[0, `${a}, tu viu ${b === 'Robô' ? 'o' : 'a'} ${b} hoje?`], [1, pick(['trabalhando sem parar', 'tava na fila da Caixa', 'tava lendo e-mail', 'tava aqui na copa kkk'])], [0, pick(['time bom é assim', 'então merece café', 'manda um abraço'])]]
  },
  ({ pick }) => {
    const [code, label] = pick(Object.entries(PROPOSAL_STAGES))
    const reaction = pick(STAGE_REACTIONS[code] ?? ['é a vida'])
    return [[0, `qual etapa tu mais gosta?`], [1, `${label}, sem dúvida`], [0, reaction]]
  },
  ({ pick }) => {
    const [code, label] = pick(Object.entries(ENGINEERING_STAGES))
    return [[0, 'engenharia tá andando?'], [1, `tem uma em ${label}`], [0, pick(ENGINEERING_REACTIONS[code])]]
  },
  ({ pick }) => [[0, `o cliente esqueceu o ${pick(['CPF', 'RG', 'comprovante', 'holerite', 'PIS'])}`], [1, pick(['corretor já tá correndo', 'manda mensagem no zap', 'esqueceu em casa?'])], [0, pick(['na próxima vem completo', 'acontece nas melhores', 'tudo se resolve'])]],
  ({ pick }) => [[0, pick(['li 200 páginas hoje', 'li 80 RGs essa semana', 'li um IR de 40 páginas'])], [1, pick(['e ainda tá de pé?', 'tu merece um troféu', 'como tu aguenta?'])], [0, pick(['café, muito café', 'amor pelo trabalho kkk', 'OCR e fé'])]],
  ({ pick }) => [[0, `a agência respondeu ${pick(['rápido', 'em 5 minutos', 'antes do almoço', 'num sábado'])}`], [1, pick(['deve ter tomado café também', 'milagre de Natal', 'tá caprichando'])], [0, pick(['café move o mundo', 'anota no calendário kkk', 'bom demais'])]],
  ({ pick }) => [[0, `quantas parcelas cabem em 30 anos?`], [1, '360, faz a conta'], [0, pick(['é muito café pra pagar', 'e todo mês o boleto lembra', 'por isso a renda importa'])]],
  ({ pick }) => [[0, `o FGTS ${pick(['entrou na entrada', 'ajudou o cliente', 'salvou a proposta'])}`], [1, pick(['FGTS é amigo da casa própria', 'extrato atualizado, né?', 'que notícia boa'])], [0, pick(['atualizado e conferido', 'eu mesma li', 'confere comigo kkk'])]],
  ({ pick }) => [[0, `o robô cadastrou ${pick(['rapidinho', 'de primeira', 'sem errar nada'])}`], [1, pick(['é treinado, né', 'eu sou bom nisso kkk', 'aprendi com os erros'])], [0, pick(['protocolo na mão!', 'confere o print depois', 'merece um café'])]],
  ({ pick }) => [[0, pick(['corretor novo entrou hoje', 'chegou corretor novo na casa'])], [1, pick(['seja bem-vindo!', 'manda o manual pra ele', 'já mandou proposta?'])], [0, pick(['já tá aprendendo o sistema', 'primeira proposta veio ótima', 'mostra o assistente pra ele'])]],
  ({ pick }) => {
    const [setup, punch] = pick(JOKES)
    return [[0, setup], [1, pick(['não sei, por quê?', 'conta logo!', 'lá vem piada...', 'hmm... desisto'])], [0, punch], [1, pick(['kkkkk péssima', 'essa foi boa', 'vou contar pro corretor', 'tu tá tomando café demais'])]]
  },
  ({ pick }) => {
    const [setup, punch] = pick(JOKES)
    return [[0, setup], [1, punch], [0, pick(['ei, essa era minha!', 'tu já sabia, né', 'kkk roubou a piada'])]]
  },
  ({ pick }) => [[0, `vistoria ${pick(['amanhã cedo', 'na sexta', 'depois do almoço'])}`], [1, pick(['o engenheiro confirmou?', 'boleto já foi pago?', 'cliente tá sabendo?'])], [0, pick(['tudo certinho', 'confirmou pelo zap', 'tá no sistema'])]],
  ({ pick }) => [[0, pick(['e-mail da agência chegou', 'Carteiro, chegou carta?'])], [1, pick(['3 respostas da Caixa', 'pedido de documento', 'desbloqueio de cadastro'])], [0, pick(['já registrei na proposta', 'o sino avisou os ADMs', 'agora é com a equipe'])]],
  ({ pick }) => [[0, `certidão ${pick(['federal', 'estadual', 'trabalhista', 'municipal'])} saiu`], [1, pick(['negativa, graças a Deus', 'tá tudo limpo', 'anexa na proposta'])], [0, pick(['conformidade agradece', 'uma a menos pra pedir', 'bora pra próxima'])]],
  ({ pick }) => [[0, pick(['o assistente explicou tudo', 'o assistente ajudou o corretor'])], [1, pick(['sobre o quê?', 'e o corretor entendeu?'])], [0, pick(['como pedir engenharia', 'quais documentos mandar', 'como ver a etapa'])]],
  ({ pick }) => [[0, `se eu fosse imóvel, seria ${pick(['casa de praia', 'apartamento', 'terreno', 'casa com quintal'])}`], [1, pick(['e eu um escritório', 'eu seria a copa kkk', 'eu um cofre, óbvio'])], [0, pick(['faz sentido', 'combina contigo', 'kkk boa'])]],
  ({ pick }) => [[0, `meta da semana: ${pick(['zero pendência', '10 aprovados', 'fila vazia', 'nenhum CEP errado'])}`], [1, pick(['bora!', 'eu topo', 'com café dá'])], [0, pick(['time unido', 'conta comigo', 'é nóis'])]],
  ({ pick }) => [[0, pick(['bom dia, time!', 'boa tarde, pessoal!', 'chegou mais um dia'])], [1, pick(['bom dia! café?', 'já tô na segunda xícara', 'presente!'])], [0, pick(['bora trabalhar', 'tô pronta pra ler', 'hoje vai ser bom'])]],
  ({ pick }) => [[0, `Fortaleza tá ${pick(['quente', 'ventando', 'chovendo', 'linda'])} hoje`], [1, pick(['e a gente aqui na copa', 'dia bom pra assinar contrato', 'café gelado então?'])], [0, pick(['tá bom demais', 'sem reclamar', 'é o Ceará, né'])]],
]

// ---------------------------------------------------------------- movimento real

const LIVE: Maker[] = [
  ({ activity, pick }) => {
    const n = activity?.office?.proposalsToday ?? 0
    if (n <= 0) return null
    return [[0, `chegaram ${plural(n, 'proposta', 'propostas')} hoje`], [1, pick(['e o dia nem acabou', 'os corretores tão on', 'bom sinal!'])], [0, pick(['li todas com carinho', 'vou ler já já', 'bora que bora'])]]
  },
  ({ activity, pick }) => {
    const n = activity?.office?.proposalsThisMonth ?? 0
    if (n <= 0) return null
    return [[0, `${plural(n, 'proposta', 'propostas')} esse mês`], [1, pick(['tá crescendo!', 'mês forte', 'é muito PDF kkk'])], [0, pick(['vamos bater recorde', 'café não pode faltar', 'orgulho desse time'])]]
  },
  ({ activity, pick }) => {
    const top = activity?.office?.topBrokersThisMonth ?? []
    if (top.length === 0) return null
    const broker = pick(top)
    return [[0, `${broker.name} já mandou ${broker.count} no mês`], [1, pick(['tá voando!', 'que corretor bom', 'alguém segura!'])], [0, pick(['merece um café', 'e com documento certinho', 'os outros que se cuidem kkk'])]]
  },
  ({ activity, pick }) => {
    const top = activity?.office?.topBrokersThisMonth ?? []
    if (top.length < 2) return null
    return [[0, `${top[0].name} ou ${top[1].name}?`], [1, 'quem manda mais?'], [0, `${top[0].name} tá na frente`], [1, pick(['mas o mês não acabou', 'disputa boa!', 'que vença o melhor'])]]
  },
  ({ activity, pick }) => {
    const stages = stagesWithCount(activity?.office?.proposalsByStatus, PROPOSAL_STAGES)
    if (stages.length === 0) return null
    const [code, n] = pick(stages)
    return [[0, `tem ${n} em ${PROPOSAL_STAGES[code]}`], [1, pick(STAGE_REACTIONS[code] ?? ['é a vida'])], [0, pick(['bora que bora', 'tamo junto', 'um café e resolvo'])]]
  },
  ({ activity, pick }) => {
    const counts = activity?.office?.proposalsByStatus ?? {}
    const n = counts.finalizado ?? 0
    if (n <= 0) return null
    return [[0, `já são ${plural(n, 'finalizada', 'finalizadas')}`], [1, pick(['chave na mão de todo mundo', 'que orgulho', 'muita família feliz'])], [0, 'é por isso que a gente trabalha']]
  },
  ({ activity, pick }) => {
    const stages = stagesWithCount(activity?.office?.engineeringByStatus, ENGINEERING_STAGES)
    if (stages.length === 0) return null
    const [code, n] = pick(stages)
    return [[0, `engenharia: ${n} em ${ENGINEERING_STAGES[code]}`], [1, pick(ENGINEERING_REACTIONS[code])], [0, pick(['o sino avisa o corretor', 'tá tudo no sistema', 'bora acompanhar'])]]
  },
  ({ activity, pick }) => {
    const n = activity?.office?.engineeringToday ?? 0
    if (n <= 0) return null
    return [[0, `${plural(n, 'engenharia nova', 'engenharias novas')} hoje`], [1, pick(['o sino tocou pros ADMs', 'matrícula conferida?', 'que dia movimentado'])], [0, pick(['bora pedir a vistoria', 'tá tudo encaminhado', 'engenheiros, preparem-se'])]]
  },
  ({ activity, pick }) => {
    const n = activity?.counts.doneToday ?? 0
    if (n <= 0) return null
    return [[0, `cadastrei ${plural(n, 'cliente', 'clientes')} na Caixa hoje`], [1, pick(['robô trabalhador!', 'e sem cair a sessão?', 'tá merecendo férias'])], [0, pick(['é só me dar café', 'protocolo atrás de protocolo', 'nem senti kkk'])]]
  },
  ({ activity, pick }) => {
    const c = activity?.counts
    const n = (c?.toReview ?? 0) + (c?.missingData ?? 0)
    if (n <= 0) return null
    return [[0, `${plural(n, 'cadastro espera', 'cadastros esperam')} alguém`], [1, pick(['falta dado ou conferência', 'os ADMs vão olhar', 'tá na aba Cadastro CAIXA'])], [0, pick(['eu espero de boa', 'com café a espera passa', 'sem pressa, com cuidado'])]]
  },
  ({ activity, pick }) => {
    const recent = activity?.recent ?? []
    if (recent.length === 0) return null
    const item = pick(recent)
    const name = firstName(item.clientName)
    if (!name) return null
    return [[0, `lembra do cadastro de ${name}?`], [1, `ficou: ${item.statusLabel}`], [0, pick(['bom saber', 'anotado', 'acompanho de perto'])]]
  },
  ({ activity, pick }) => {
    const clients = activity?.office?.latestClients ?? []
    if (clients.length === 0) return null
    const name = pick(clients)
    return [[0, `li os documentos de ${name}`], [1, pick(['tava tudo certo?', 'e aí, completo?', 'foto boa dessa vez?'])], [0, pick(['quase tudo', 'certinho!', 'faltou só um extrato'])]]
  },
  ({ activity, pick }) => {
    const cities = activity?.office?.latestCities ?? []
    if (cities.length === 0) return null
    const city = pick(cities)
    return [[0, `chegou proposta de ${city}`], [1, pick([`${city} tá bombando`, 'conheço, lugar bom', 'imóvel bonito?'])], [0, pick(['a casa tem quintal', 'apartamento novinho', 'perto de tudo'])]]
  },
  ({ activity, pick }) => {
    const n = activity?.email?.lastRecorded ?? 0
    if (!activity?.email?.configured || n <= 0) return null
    return [[0, `registrei ${plural(n, 'resposta', 'respostas')} da agência`], [1, pick(['Carteiro rápido!', 'já foi pro sino?', 'a Caixa tá falante'])], [0, pick(['tá tudo na aba E-mail', 'os ADMs já viram', 'carta entregue!'])]]
  },
  ({ activity, pick }) => {
    if (!activity || activity.robot.online) return null
    return [[0, 'cadê a sessão da Caixa?'], [1, 'tô sem login agora'], [0, pick(['um ADM entra pelo site', 'espera o "Entrar" no site', 'aproveita e toma café'])]]
  },
]

// ---------------------------------------------------------------- sorteio

function fits(chat: Chat | null): chat is Chat {
  return Boolean(chat && chat.length >= 2 && chat.every(([, text]) => text.length > 0 && text.length <= MAX_LINE))
}

/** Gerador de papos sem repetir os últimos. */
export function createCopaTalk(rand: () => number = Math.random) {
  const recent: string[] = []
  const seen = new Set<string>()
  const pick: Pick = (items) => items[Math.floor(rand() * items.length)]

  const remember = (chat: Chat) => {
    const key = chat.map(([, text]) => text).join('|')
    recent.push(key)
    seen.add(key)
    if (recent.length > HISTORY) seen.delete(recent.shift() as string)
  }
  const isNew = (chat: Chat) => !seen.has(chat.map(([, text]) => text).join('|'))

  return {
    next(activity: AgentActivity | null): Chat {
      const ctx: Ctx = { activity, pick, rand }
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const roll = rand()
        const maker: Maker =
          roll < LIVE_CHANCE
            ? pick(LIVE)
            : roll < LIVE_CHANCE + 0.1
              ? () => pick(CLASSICS)
              : roll < LIVE_CHANCE + 0.1 + NEW_LOOK_CHANCE
                ? rand() < 0.6
                  ? () => pick(NEW_LOOK)
                  : pick(NEW_LOOK_MAKERS)
                : pick(TEMPLATES)
        const chat = maker(ctx)
        if (fits(chat) && isNew(chat)) {
          remember(chat)
          return chat
        }
      }
      const fallback = pick(CLASSICS)
      remember(fallback)
      return fallback
    },
  }
}

