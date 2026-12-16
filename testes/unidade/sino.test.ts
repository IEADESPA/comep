// O sino (src/componentes/useSino.ts): o aviso que a pessoa tocou nunca volta a aparecer como não lido por causa de
// uma leitura atrasada (#142, 09/12/2026). Abrir o sino lê os avisos de novo (Layout.tsx); no celular lento, essa
// leitura é atendida pelo banco ANTES de o toque ser gravado e chega DEPOIS dele, ainda com o aviso não lido. Essa
// leitura não vale: o sino lê de novo quando os toques terminam de gravar. O teste roda o gancho de verdade, montado
// com um React de mentira só de ganchos (apoio/reactDeMentira.ts) e com os pedidos ao banco parados numa fila
// (apoio/notificacoesDeMentira.ts), e escolhe a ordem em que as respostas chegam. Os casos contam as leituras, porque
// cada uma vai ao banco (e gasta a cota de logs do Supabase): nem uma a menos (o sino ficaria parado, e o toque que
// falhou, escondido), nem uma a mais (um laço de leituras enquanto o toque grava).
// Desde o #143 (14/12/2026): o toque que o banco não grava volta o aviso a não lido, com a mensagem no painel (o painel
// desenhado com o React de verdade, no fim do arquivo), e o "Marcar todos" vai só até a leitura que a tela mostra.
// Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { PainelAvisos } from '../../src/componentes/Sino.tsx'
import type { Sino, useSino } from '../../src/componentes/useSino.ts'
import type { MinhaConta } from '../../src/dados/perfis.ts'
import type { fila, Leitura, Notificacao, Toque } from './apoio/notificacoesDeMentira.ts'
import { montar } from './apoio/montar.ts'
import type { montarGancho } from './apoio/reactDeMentira.ts'

type Gancho = { readonly atual: Sino; desmontar: () => void }
/** O módulo montado: os tipos vêm dos arquivos (o `tsc -b` confere, pelo tsconfig.testes.json). */
type Modulo = { useSino: typeof useSino; montarGancho: typeof montarGancho; fila: typeof fila }

const CONTA: MinhaConta = { pessoaId: 'p-ficticia', nome: 'Pb. Fictício', perfis: ['ministro'], igrejasEmQueSouParte: [] }
const QUANDO = '2026-12-09T13:00:00Z'
/** A mensagem do toque que falhou (#143). */
const NAO_MARCOU = 'Não foi possível marcar como lido. Tente de novo.'
type Resposta = Parameters<Leitura['responder']>[0]

function aviso(id: string, lido: boolean): Notificacao {
  return { id, tipo: 'recado', titulo: `Aviso ${id}`, texto: 'Texto de mentira.', link: null, urgente: false, quando: QUANDO, lida_em: lido ? QUANDO : null, enviada_por: null }
}

/** A chegada do aviso mais novo que a leitura viu (#143): o texto do banco, com os microssegundos. */
const CHEGADA = '2026-12-09T10:00:00.123456-03:00'

/**
 * O que o banco responde: os avisos da lista (o id e se está lido), quantos não lidos ficam fora dela (a lista traz os
 * 30 mais novos) e até onde a leitura chegou.
 */
function banco(avisos: Record<string, boolean>, foraDaLista = 0, ultimaChegada: string | null = CHEGADA): Resposta {
  const itens = Object.entries(avisos).map(([id, lido]) => aviso(id, lido))
  return { dados: { itens, nao_lidas: itens.filter((n) => n.lida_em === null).length + foraDaLista, ultima_chegada: ultimaChegada }, erro: null }
}

const andar = async () => {
  for (let i = 0; i < 5; i++) await new Promise<void>((pronto) => setImmediate(pronto))
}

describe('o sino: o aviso tocado continua lido quando a leitura chega depois do toque, e a leitura que não vale é refeita uma vez (#142)', () => {
  let m: Modulo
  let sino: Gancho | null = null
  const globais = globalThis as unknown as Record<string, unknown>
  /** o relógio de 5 minutos do sino (só anda quando o teste manda) */
  let relogio: (() => void) | null = null

  before(async () => {
    m = await montar<Modulo>(
      'sino',
      `export { useSino } from './src/componentes/useSino'
       export { montarGancho } from 'react'
       export { fila } from './src/dados/notificacoes'`,
      {},
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'src/dados/notificacoes.ts': 'testes/unidade/apoio/notificacoesDeMentira.ts' },
    )
    // o sino lê de novo a cada 5 minutos e ao voltar para a aba: aqui, o relógio e a aba não andam sozinhos
    globais.window = {
      setInterval: (atualizar: () => void) => {
        relogio = atualizar
        return 1
      },
      clearInterval: () => {
        relogio = null
      },
    }
    globais.document = { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} }
  })
  after(() => {
    delete globais.window
    delete globais.document
  })
  beforeEach(() => {
    m.fila.leituras.splice(0)
    m.fila.toques.splice(0)
    m.fila.leiturasPedidas = 0
  })
  afterEach(() => {
    sino?.desmontar()
    sino = null
  })

  const leiturasNoAr = () => m.fila.leituras.length

  async function responderLeitura(resposta: Resposta) {
    const leitura = m.fila.leituras.shift()
    assert.ok(leitura, 'havia uma leitura esperando a resposta')
    leitura.responder(resposta)
    await andar()
  }
  async function responderToque(resposta: Parameters<Toque['responder']>[0]) {
    const toque = m.fila.toques.shift()
    assert.ok(toque, 'havia um toque esperando a resposta')
    toque.responder(resposta)
    await andar()
  }
  /** O toque fica sem resposta do banco (sem conexão): a promessa é rejeitada. */
  async function falharToque() {
    const toque = m.fila.toques.shift()
    assert.ok(toque, 'havia um toque esperando a resposta')
    toque.falhar(new Error('Failed to fetch'))
    await andar()
  }
  /** A leitura que não valeu é refeita UMA vez, já com o banco como está agora, e o sino para de ler. */
  async function responderAReleitura(resposta: Resposta) {
    assert.equal(leiturasNoAr(), 1, 'o sino lê de novo, uma vez')
    await responderLeitura(resposta)
    assert.equal(leiturasNoAr(), 0, 'e para de ler')
  }
  function semLeituraNoAr(momento: string) {
    assert.equal(leiturasNoAr(), 0, `${momento}: o sino não lê de novo`)
  }

  /** Monta o sino com a primeira leitura respondida. */
  async function abrir(avisos: Record<string, boolean>, foraDaLista = 0, ultimaChegada: string | null = CHEGADA): Promise<Gancho> {
    sino = m.montarGancho(m.useSino, CONTA)
    await andar()
    await responderLeitura(banco(avisos, foraDaLista, ultimaChegada))
    assert.equal(sino.atual.carregado, true)
    return sino
  }
  /** Abrir o sino (Layout.tsx) lê os avisos de novo; a leitura fica parada até o teste responder. */
  async function abrirOSino(s: Gancho) {
    s.atual.recarregar()
    await andar()
    assert.equal(leiturasNoAr(), 1, 'abrir o sino lê de novo')
  }
  async function passarCincoMinutos() {
    assert.ok(relogio, 'o relógio de 5 minutos está ligado')
    relogio()
    await andar()
  }
  function continuaLido(s: Gancho, chave: string, momento: string) {
    assert.ok(s.atual.lidos.has(chave), `${momento}: o aviso ${chave} continua lido`)
    assert.equal(s.atual.naoLidos, 0, `${momento}: a bolinha do sino não volta`)
  }
  const chaves = (s: Gancho) => s.atual.itens.map((i) => i.chave)

  it('a leitura que saiu ao abrir o sino chega com o toque ainda gravando: o aviso continua lido', async () => {
    const s = await abrir({ A: false, B: true })
    assert.equal(s.atual.naoLidos, 1)
    await abrirOSino(s)
    s.atual.marcarLido('A')
    await andar()
    assert.deepEqual(m.fila.toques.map((t) => t.ids), [['A']])
    continuaLido(s, 'A', 'logo depois do toque')
    // o banco atendeu a leitura antes do toque (ainda não lido), e a resposta chega agora
    await responderLeitura(banco({ A: false, B: true }))
    continuaLido(s, 'A', 'depois da leitura atrasada')
    semLeituraNoAr('com o toque ainda gravando')
    await responderToque({ dados: 1, erro: null })
    await responderAReleitura(banco({ A: true, B: true }))
    continuaLido(s, 'A', 'depois de o toque gravar')
    assert.equal(m.fila.leiturasPedidas, 3, 'ao todo: a de entrar, a de abrir o sino (que não valeu) e a refeita')
  })

  it('o toque já gravou, e a leitura que saiu antes dele chega depois: o aviso continua lido', async () => {
    const s = await abrir({ A: false, B: true })
    await abrirOSino(s)
    s.atual.marcarLido('A')
    await andar()
    await responderToque({ dados: 1, erro: null })
    assert.equal(leiturasNoAr(), 1, 'só a leitura de abrir o sino')
    await responderLeitura(banco({ A: false, B: true }))
    continuaLido(s, 'A', 'depois da leitura atrasada')
    await responderAReleitura(banco({ A: true, B: true }))
    continuaLido(s, 'A', 'no fim')
    assert.equal(m.fila.leiturasPedidas, 3)
  })

  it('a leitura que saiu com o toque ainda gravando (o banco a atendeu antes de gravar) também não desmarca', async () => {
    const s = await abrir({ A: false, B: true })
    s.atual.marcarLido('A')
    await andar()
    await abrirOSino(s)
    await responderLeitura(banco({ A: false, B: true }))
    continuaLido(s, 'A', 'depois da leitura atrasada')
    semLeituraNoAr('com o toque ainda gravando')
    await responderToque({ dados: 1, erro: null })
    await responderAReleitura(banco({ A: true, B: true }))
    continuaLido(s, 'A', 'no fim')
    assert.equal(m.fila.leiturasPedidas, 3)
  })

  it('"Marcar todos como lidos": a leitura atrasada não traz de volta a bolinha nem a contagem (nem a dos que ficam fora da lista)', async () => {
    const s = await abrir({ A: false, B: false }, 5)
    assert.equal(s.atual.naoLidos, 7)
    await abrirOSino(s)
    s.atual.marcarTodos()
    await andar()
    assert.deepEqual(m.fila.toques.map((t) => [t.ids, t.ate]), [[null, CHEGADA]], 'até onde a leitura chegou (#143)')
    assert.equal(s.atual.naoLidos, 0)
    await responderLeitura(banco({ A: false, B: false }, 5))
    continuaLido(s, 'A', 'depois da leitura atrasada')
    continuaLido(s, 'B', 'depois da leitura atrasada')
    await responderToque({ dados: 7, erro: null })
    await responderAReleitura(banco({ A: true, B: true }))
    continuaLido(s, 'A', 'no fim')
  })

  it('a leitura que sai depois do toque gravado vale: o aviso novo chega não lido, e o tocado continua lido', async () => {
    const s = await abrir({ A: false, B: true })
    s.atual.marcarLido('A')
    await andar()
    await responderToque({ dados: 1, erro: null })
    semLeituraNoAr('o toque gravou, sem leitura descartada')
    await abrirOSino(s)
    await responderLeitura(banco({ C: false, A: true, B: true }))
    assert.deepEqual(chaves(s), ['C', 'A', 'B'])
    assert.ok(!s.atual.lidos.has('C'), 'o aviso novo chega não lido')
    assert.ok(s.atual.lidos.has('A'))
    assert.equal(s.atual.naoLidos, 1)
    semLeituraNoAr('sem leitura a mais')
    assert.equal(m.fila.leiturasPedidas, 2)
  })

  it('o banco não gravou o lido (o toque falhou): a leitura seguinte mostra o aviso como não lido, que é a verdade', async () => {
    const s = await abrir({ A: false, B: true })
    await abrirOSino(s)
    s.atual.marcarLido('A')
    await andar()
    await responderToque({ dados: null, erro: 'Não foi possível concluir. Tente de novo.' })
    await responderLeitura(banco({ A: false, B: true }))
    await responderAReleitura(banco({ A: false, B: true }))
    assert.ok(!s.atual.lidos.has('A'))
    assert.equal(s.atual.naoLidos, 1)
    assert.equal(s.atual.erro, NAO_MARCOU, 'com a mensagem (#143)')
  })

  it('o toque falha DEPOIS de a leitura atrasada chegar: o sino lê de novo e mostra o aviso não lido, que é a verdade', async () => {
    const s = await abrir({ A: false, B: true })
    await abrirOSino(s)
    s.atual.marcarLido('A')
    await andar()
    await responderLeitura(banco({ A: false, B: true }))
    continuaLido(s, 'A', 'com o toque ainda gravando')
    semLeituraNoAr('com o toque ainda gravando')
    await responderToque({ dados: null, erro: 'Não foi possível concluir. Tente de novo.' })
    await responderAReleitura(banco({ A: false, B: true }))
    assert.ok(!s.atual.lidos.has('A'), 'o aviso volta a não lido')
    assert.equal(s.atual.naoLidos, 1)
    assert.equal(s.atual.erro, NAO_MARCOU, 'com a mensagem (#143)')
  })

  it('o toque fica sem resposta do banco (a promessa rejeitada): o sino lê de novo, mostra a verdade e não fica parado', async () => {
    const s = await abrir({ A: false, B: true })
    await abrirOSino(s)
    s.atual.marcarLido('A')
    await andar()
    await responderLeitura(banco({ A: false, B: true }))
    semLeituraNoAr('com o toque ainda gravando')
    await falharToque()
    await responderAReleitura(banco({ A: false, B: true }))
    assert.ok(!s.atual.lidos.has('A'), 'o aviso volta a não lido')
    assert.equal(s.atual.naoLidos, 1)
    assert.equal(s.atual.erro, NAO_MARCOU, 'com a mensagem (#143)')
    // o toque que falhou não conta mais como "gravando": a leitura seguinte vale, e o aviso novo aparece
    await abrirOSino(s)
    await responderLeitura(banco({ N: false, A: false, B: true }))
    assert.deepEqual(chaves(s), ['N', 'A', 'B'])
    assert.equal(s.atual.naoLidos, 2)
    semLeituraNoAr('no fim')
  })

  it('dois toques seguidos, com a leitura de abrir o sino no ar: nada desmarca, e o sino lê de novo uma vez, só depois do segundo gravar', async () => {
    const s = await abrir({ A: false, B: false, C: false })
    await abrirOSino(s)
    s.atual.marcarLido('A')
    await andar()
    s.atual.marcarLido('B')
    await andar()
    assert.deepEqual(m.fila.toques.map((t) => t.ids), [['A'], ['B']])
    assert.equal(s.atual.naoLidos, 1)
    await responderToque({ dados: 1, erro: null }) // o A gravou; o B ainda grava
    assert.equal(leiturasNoAr(), 1, 'só a leitura de abrir o sino')
    await responderLeitura(banco({ A: false, B: false, C: false })) // a atrasada
    assert.ok(s.atual.lidos.has('A') && s.atual.lidos.has('B'), 'a leitura atrasada não desmarca')
    assert.equal(s.atual.naoLidos, 1)
    semLeituraNoAr('com o B ainda gravando')
    await responderToque({ dados: 1, erro: null })
    await responderAReleitura(banco({ A: true, B: true, C: false }))
    assert.ok(s.atual.lidos.has('A') && s.atual.lidos.has('B') && !s.atual.lidos.has('C'))
    assert.equal(s.atual.naoLidos, 1)
    assert.equal(m.fila.leiturasPedidas, 3, 'ao todo: a de entrar, a de abrir o sino (que não valeu) e a refeita')
  })

  it('dois toques, e a leitura atrasada chega antes de os dois gravarem: o primeiro que grava não lê; o segundo lê uma vez; o toque seguinte, sem leitura no ar, não lê', async () => {
    const s = await abrir({ A: false, B: false, C: false })
    await abrirOSino(s)
    s.atual.marcarLido('A')
    await andar()
    s.atual.marcarLido('B')
    await andar()
    await responderLeitura(banco({ A: false, B: false, C: false })) // a atrasada, com os dois gravando
    assert.ok(s.atual.lidos.has('A') && s.atual.lidos.has('B'), 'a leitura atrasada não desmarca')
    semLeituraNoAr('com os dois gravando')
    await responderToque({ dados: 1, erro: null })
    semLeituraNoAr('o A gravou, mas o B ainda grava')
    await responderToque({ dados: 1, erro: null })
    await responderAReleitura(banco({ A: true, B: true, C: false }))
    s.atual.marcarLido('C')
    await andar()
    await responderToque({ dados: 1, erro: null })
    semLeituraNoAr('o toque no C, sem leitura no ar')
    continuaLido(s, 'C', 'no fim')
    assert.equal(m.fila.leiturasPedidas, 3)
  })

  it('o sino fechado e aberto de novo com o toque gravando: nem a leitura de antes do toque nem a que saiu com ele gravando desmarcam', async () => {
    const s = await abrir({ A: false, B: true })
    await abrirOSino(s)
    s.atual.marcarLido('A')
    await andar()
    s.atual.recarregar() // fechou e abriu o sino de novo
    await andar()
    assert.equal(leiturasNoAr(), 2)
    await responderLeitura(banco({ A: false, B: true })) // a de antes do toque
    continuaLido(s, 'A', 'depois da 1ª leitura atrasada')
    await responderLeitura(banco({ A: false, B: true })) // a que saiu com o toque gravando (o banco a atendeu antes de gravar)
    continuaLido(s, 'A', 'depois da 2ª leitura atrasada')
    semLeituraNoAr('com o toque ainda gravando')
    await responderToque({ dados: 1, erro: null })
    await responderAReleitura(banco({ A: true, B: true }))
    continuaLido(s, 'A', 'no fim')
    assert.equal(m.fila.leiturasPedidas, 4)
  })

  it('o toque que demora a gravar (até o tempo limite de 30 s): o relógio de 5 minutos lê uma vez por volta, sem laço; quando o toque grava, o sino lê uma vez e o aviso novo aparece', async () => {
    const s = await abrir({ A: false, B: true })
    s.atual.marcarLido('A')
    await andar()
    for (let volta = 1; volta <= 3; volta++) {
      await passarCincoMinutos()
      assert.equal(leiturasNoAr(), 1, `volta ${volta}: o relógio lê`)
      // o banco atendeu antes de gravar o toque: a leitura não vale, e o aviso novo N espera o toque gravar
      await responderLeitura(banco({ N: false, A: false, B: true }))
      semLeituraNoAr(`volta ${volta}, com o toque ainda gravando`)
      assert.deepEqual(chaves(s), ['A', 'B'])
      continuaLido(s, 'A', `volta ${volta}`)
    }
    await responderToque({ dados: 1, erro: null })
    await responderAReleitura(banco({ N: false, A: true, B: true }))
    assert.deepEqual(chaves(s), ['N', 'A', 'B'])
    assert.ok(!s.atual.lidos.has('N') && s.atual.lidos.has('A'))
    assert.equal(s.atual.naoLidos, 1)
    assert.equal(m.fila.leiturasPedidas, 5, 'ao todo: a de entrar, uma por volta do relógio e a refeita')
  })

  it('seis toques seguidos, cada um com uma leitura no ar: no máximo uma leitura a mais por toque, e o sino para', async () => {
    const ids = ['A', 'B', 'C', 'D', 'E', 'F']
    const noBanco: Record<string, boolean> = Object.fromEntries(ids.map((id) => [id, false]))
    const s = await abrir(noBanco)
    await abrirOSino(s)
    for (const id of ids) {
      const antesDoToque = { ...noBanco }
      s.atual.marcarLido(id)
      await andar()
      await responderToque({ dados: 1, erro: null })
      noBanco[id] = true
      await responderLeitura(banco(antesDoToque)) // a que estava no ar, atendida antes do toque
      assert.ok(s.atual.lidos.has(id), `o ${id} continua lido`)
      assert.equal(leiturasNoAr(), 1, `depois do toque no ${id}: uma leitura a mais`)
    }
    await responderAReleitura(banco(noBanco))
    assert.equal(s.atual.naoLidos, 0)
    assert.equal(m.fila.leiturasPedidas, 2 + ids.length, 'a de entrar, a de abrir o sino e uma por toque')
  })

  it('duas leituras no ar sem toque (o relógio de 5 minutos e, logo depois, abrir o sino): a mais velha, chegando por último, não apaga o aviso novo que a mais nova trouxe', async () => {
    const s = await abrir({ A: false })
    await passarCincoMinutos()
    s.atual.recarregar()
    await andar()
    assert.equal(leiturasNoAr(), 2)
    const [maisVelha, maisNova] = m.fila.leituras.splice(0)
    maisNova.responder(banco({ N: false, A: false }))
    await andar()
    assert.deepEqual(chaves(s), ['N', 'A'])
    maisVelha.responder(banco({ A: false }))
    await andar()
    assert.deepEqual(chaves(s), ['N', 'A'], 'a leitura mais velha não vale')
    assert.equal(s.atual.naoLidos, 2)
    semLeituraNoAr('no fim')
  })

  it('sair do sistema (o sino desmonta) com a leitura e o toque no ar: o relógio desliga, e as respostas que chegam depois não fazem o sino ler', async () => {
    const s = await abrir({ A: false, B: true })
    await abrirOSino(s)
    s.atual.marcarLido('A')
    await andar()
    s.desmontar()
    sino = null
    assert.equal(relogio, null, 'o relógio de 5 minutos desligou')
    await responderLeitura(banco({ A: false, B: true }))
    await responderToque({ dados: 1, erro: null })
    semLeituraNoAr('depois de desmontar')
    assert.equal(m.fila.leiturasPedidas, 2)
  })

  it('"Marcar todos" e, com ele gravando, chega um aviso novo: a leitura refeita o mostra não lido', async () => {
    const s = await abrir({ A: false, B: false })
    await abrirOSino(s)
    s.atual.marcarTodos()
    await andar()
    await responderLeitura(banco({ A: false, B: false }))
    await responderToque({ dados: 2, erro: null })
    await responderAReleitura(banco({ N: false, A: true, B: true }))
    assert.ok(!s.atual.lidos.has('N'), 'o aviso novo não fica marcado como lido')
    assert.equal(s.atual.naoLidos, 1)
  })

  it('o toque com não lidos fora da lista dos 30: a contagem desce 1, e a leitura atrasada não a sobe de volta', async () => {
    const s = await abrir({ A: false, B: false }, 5)
    assert.equal(s.atual.naoLidos, 7)
    await abrirOSino(s)
    s.atual.marcarLido('A')
    await andar()
    assert.equal(s.atual.naoLidos, 6)
    await responderToque({ dados: 1, erro: null })
    await responderLeitura(banco({ A: false, B: false }, 5))
    assert.equal(s.atual.naoLidos, 6, 'depois da leitura atrasada')
    await responderAReleitura(banco({ A: true, B: false }, 5))
    assert.equal(s.atual.naoLidos, 6, 'no fim')
  })

  // #143, m1: sem leitura no ar, nada mostrava a verdade depois do toque que falhou; o aviso ficava como lido até a
  // próxima leitura (5 minutos, voltar à aba ou abrir o sino), sem mensagem. Agora o toque que falha desfaz na tela o
  // que marcou e diz que não deu, sem ir ao banco de novo.
  it('o toque falha (o banco diz que não) sem leitura no ar: o aviso volta a não lido, a contagem volta e a mensagem aparece, sem leitura a mais (#143)', async () => {
    const s = await abrir({ A: false, B: true })
    assert.equal(s.atual.erro, null, 'sem mensagem ao abrir')
    s.atual.marcarLido('A')
    await andar()
    continuaLido(s, 'A', 'logo depois do toque')
    await responderToque({ dados: null, erro: 'Não foi possível concluir. Tente de novo.' })
    assert.ok(!s.atual.lidos.has('A'), 'o aviso volta a não lido')
    assert.equal(s.atual.naoLidos, 1, 'a bolinha do sino volta')
    assert.equal(s.atual.erro, NAO_MARCOU)
    semLeituraNoAr('depois do toque que falhou')
    assert.equal(m.fila.leiturasPedidas, 1, 'só a de entrar')
  })

  it('o toque fica sem resposta do banco (a promessa rejeitada) sem leitura no ar: o aviso volta a não lido, com a mensagem (#143)', async () => {
    const s = await abrir({ A: false, B: true }, 3)
    assert.equal(s.atual.naoLidos, 4)
    s.atual.marcarLido('A')
    await andar()
    assert.equal(s.atual.naoLidos, 3)
    await falharToque()
    assert.ok(!s.atual.lidos.has('A'), 'o aviso volta a não lido')
    assert.equal(s.atual.naoLidos, 4, 'a contagem volta, com os de fora da lista')
    assert.equal(s.atual.erro, NAO_MARCOU)
    semLeituraNoAr('depois do toque que falhou')
  })

  it('"Marcar todos" falha sem leitura no ar: todos voltam a não lidos, a contagem volta (com os de fora da lista) e a mensagem aparece (#143)', async () => {
    const s = await abrir({ A: false, B: false, C: true }, 5)
    assert.equal(s.atual.naoLidos, 7)
    s.atual.marcarTodos()
    await andar()
    assert.equal(s.atual.naoLidos, 0)
    await responderToque({ dados: null, erro: 'Não foi possível concluir. Tente de novo.' })
    assert.ok(!s.atual.lidos.has('A') && !s.atual.lidos.has('B'), 'os dois voltam a não lidos')
    assert.ok(s.atual.lidos.has('C'), 'o que já era lido continua lido')
    assert.equal(s.atual.naoLidos, 7)
    assert.equal(s.atual.erro, NAO_MARCOU)
    semLeituraNoAr('depois do toque que falhou')
  })

  it('dois toques, o primeiro falha e o segundo grava: só o do primeiro volta a não lido; a mensagem some no toque seguinte (#143)', async () => {
    const s = await abrir({ A: false, B: false, C: false })
    s.atual.marcarLido('A')
    await andar()
    s.atual.marcarLido('B')
    await andar()
    assert.equal(s.atual.naoLidos, 1)
    await responderToque({ dados: null, erro: 'Não foi possível concluir. Tente de novo.' }) // o A
    await responderToque({ dados: 1, erro: null }) // o B
    assert.ok(!s.atual.lidos.has('A'), 'o A volta a não lido')
    assert.ok(s.atual.lidos.has('B'), 'o B continua lido')
    assert.equal(s.atual.naoLidos, 2)
    assert.equal(s.atual.erro, NAO_MARCOU)
    // tocar de novo tira a mensagem; agora grava
    s.atual.marcarLido('A')
    await andar()
    assert.equal(s.atual.erro, null, 'a mensagem some no toque seguinte')
    await responderToque({ dados: 1, erro: null })
    assert.ok(s.atual.lidos.has('A'), 'depois de tocar de novo, o A fica lido')
    assert.equal(s.atual.naoLidos, 1, 'só o C')
    assert.equal(s.atual.erro, null)
    semLeituraNoAr('no fim')
    assert.equal(m.fila.leiturasPedidas, 1, 'só a de entrar')
  })

  // O portão do #143 (14/12/2026, m1): a mensagem mandava tentar de novo sem haver o que tentar, até recarregar a página.
  it('o toque fica sem resposta, mas a leitura seguinte traz o aviso lido (o banco gravou depois, ou foi lido em outro aparelho): a mensagem sai e não volta (#143)', async () => {
    const s = await abrir({ A: false, B: true })
    s.atual.marcarLido('A')
    await andar()
    await falharToque()
    assert.equal(s.atual.erro, NAO_MARCOU)
    await passarCincoMinutos()
    await responderLeitura(banco({ A: true, B: true }))
    continuaLido(s, 'A', 'depois da leitura que vale')
    assert.equal(s.atual.erro, null, 'a mensagem sai: não há o que tentar de novo')
    // um aviso novo, não lido, não traz de volta a mensagem do toque de antes
    await passarCincoMinutos()
    await responderLeitura(banco({ N: false, A: true, B: true }))
    assert.equal(s.atual.naoLidos, 1)
    assert.equal(s.atual.erro, null, 'e não volta com o aviso novo')
  })

  it('o aviso do toque que falhou continua não lido no banco: a leitura seguinte (abrir o sino de novo) deixa a mensagem (#143)', async () => {
    const s = await abrir({ A: false, B: false })
    s.atual.marcarLido('A')
    await andar()
    await responderToque({ dados: null, erro: 'Não foi possível concluir. Tente de novo.' })
    await abrirOSino(s)
    await responderLeitura(banco({ A: false, B: true }))
    assert.equal(s.atual.naoLidos, 1)
    assert.equal(s.atual.erro, NAO_MARCOU, 'o A ainda espera o toque')
    // a leitura que também falha (sem internet) não diz nada do A: a mensagem fica
    await abrirOSino(s)
    await responderLeitura({ dados: null, erro: 'Não foi possível concluir. Tente de novo.' })
    assert.equal(s.atual.naoLidos, 1)
    assert.equal(s.atual.erro, NAO_MARCOU, 'a leitura com erro não tira a mensagem')
    // o B não lido não segura a mensagem do A
    await abrirOSino(s)
    await responderLeitura(banco({ A: true, B: false }))
    assert.equal(s.atual.naoLidos, 1)
    assert.equal(s.atual.erro, null)
  })

  it('"Marcar todos" falha com os não lidos só fora da lista: a mensagem fica enquanto houver não lido, e sai quando a leitura diz que não há (#143)', async () => {
    const s = await abrir({ A: true }, 5)
    s.atual.marcarTodos()
    await andar()
    await falharToque()
    assert.equal(s.atual.naoLidos, 5)
    assert.equal(s.atual.erro, NAO_MARCOU)
    await abrirOSino(s)
    await responderLeitura(banco({ A: true }, 5))
    assert.equal(s.atual.erro, NAO_MARCOU, 'ainda há 5 para marcar')
    await abrirOSino(s)
    await responderLeitura(banco({ A: true }))
    assert.equal(s.atual.naoLidos, 0)
    assert.equal(s.atual.erro, null)
  })

  // #143, m5: o "Marcar todos" mandava null, e o banco marcava também o aviso que chegou depois da última leitura.
  // Agora ele manda até onde chegou a leitura que a tela mostra (a ultima_chegada), e o banco marca só até ali.
  it('"Marcar todos" manda até onde chegou a leitura que a tela mostra, e não null (#143)', async () => {
    const s = await abrir({ A: false, B: false }, 5, '2026-12-09T10:05:00.654321-03:00')
    s.atual.marcarTodos()
    await andar()
    assert.deepEqual(m.fila.toques.map((t) => [t.ids, t.ate]), [[null, '2026-12-09T10:05:00.654321-03:00']])
    assert.equal(s.atual.naoLidos, 0)
    await responderToque({ dados: 7, erro: null })
    semLeituraNoAr('no fim')
  })

  it('"Marcar todos" sem saber até onde a leitura chegou (a chegada nula): nada vai ao banco e nada muda na tela (#143)', async () => {
    const s = await abrir({ A: false }, 2, null)
    s.atual.marcarTodos()
    await andar()
    assert.deepEqual(m.fila.toques, [], 'nenhum toque vai ao banco')
    assert.ok(!s.atual.lidos.has('A'), 'o aviso continua não lido na tela')
    assert.equal(s.atual.naoLidos, 3)
    assert.equal(s.atual.erro, null)
    semLeituraNoAr('no fim')
  })

  it('a leitura descartada (com um toque gravando) não muda até onde o "Marcar todos" marca; a que vale muda (#143)', async () => {
    const T1 = '2026-12-09T10:00:00.111111-03:00'
    const T2 = '2026-12-09T10:07:00.222222-03:00'
    const s = await abrir({ A: false, B: false }, 0, T1)
    s.atual.marcarLido('A')
    await andar()
    await abrirOSino(s)
    // o banco atendeu antes de gravar o A, e o aviso novo N já tinha chegado: a leitura não vale, e a tela não mostra o N
    await responderLeitura(banco({ N: false, A: false, B: false }, 0, T2))
    assert.deepEqual(chaves(s), ['A', 'B'])
    s.atual.marcarTodos()
    await andar()
    assert.deepEqual(m.fila.toques.map((t) => [t.ids, t.ate]), [[['A'], null], [null, T1]], 'o "Marcar todos" vai só até o que a tela mostra')
    await responderToque({ dados: 1, erro: null })
    await responderToque({ dados: 1, erro: null })
    await responderAReleitura(banco({ N: false, A: true, B: true }, 0, T2))
    assert.ok(!s.atual.lidos.has('N'), 'o N chega não lido')
    assert.equal(s.atual.naoLidos, 1)
    s.atual.marcarTodos()
    await andar()
    assert.deepEqual(m.fila.toques.map((t) => [t.ids, t.ate]), [[null, T2]], 'depois da leitura que valeu, até o N')
  })
})

describe('o painel do sino: o toque que falhou aparece numa mensagem curta (#143)', () => {
  type Painel = { PainelAvisos: typeof PainelAvisos }
  let painel: Painel

  before(async () => {
    // o painel de verdade, com o React de verdade (sem trocas)
    painel = await montar<Painel>('sino-painel', `export { PainelAvisos } from './src/componentes/Sino'`)
  })

  function desenhar(erro: string | null): string {
    const sino: Sino = {
      itens: [{ chave: 'A', area: 'pessoas', icone: 'aviso', titulo: 'Aviso A', texto: 'Texto de mentira.', quando: QUANDO, para: null, urgente: false, de: null }],
      carregado: true,
      lidos: new Set(),
      naoLidos: 1,
      erro,
      marcarLido: () => {},
      marcarTodos: () => {},
      recarregar: () => {},
    }
    return renderToStaticMarkup(h(MemoryRouter, null, h(painel.PainelAvisos, { sino, veMural: false, fechar: () => {} })))
  }

  it('com o toque que falhou, a mensagem aparece como alerta, logo abaixo do título', () => {
    const html = desenhar(NAO_MARCOU)
    assert.ok(html.includes(`</div><p class="erro" role="alert">${NAO_MARCOU}</p>`), html)
  })

  it('sem erro, nenhuma mensagem', () => {
    const html = desenhar(null)
    assert.ok(!html.includes('role="alert"'), html)
    assert.ok(!html.includes(NAO_MARCOU))
  })
})
