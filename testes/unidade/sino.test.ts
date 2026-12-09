// O sino (src/componentes/useSino.ts): o aviso que a pessoa tocou nunca volta a aparecer como não lido por causa de
// uma leitura atrasada (#142, 09/12/2026). Abrir o sino lê os avisos de novo (Layout.tsx); no celular lento, essa
// leitura é atendida pelo banco ANTES de o toque ser gravado e chega DEPOIS dele, ainda com o aviso não lido. O teste
// roda o gancho de verdade, montado com um React de mentira só de ganchos (apoio/reactDeMentira.ts) e com os pedidos
// ao banco parados numa fila (apoio/notificacoesDeMentira.ts), e escolhe a ordem em que as respostas chegam.
// Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import type { Sino } from '../../src/componentes/useSino.ts'
import type { MinhaConta } from '../../src/dados/perfis.ts'
import type { Leitura, Notificacao, Toque } from './apoio/notificacoesDeMentira.ts'
import { montar } from './apoio/montar.ts'

type Gancho = { readonly atual: Sino; desmontar: () => void }
type Modulo = {
  useSino: (conta: MinhaConta | null) => Sino
  montarGancho: (gancho: (conta: MinhaConta | null) => Sino, conta: MinhaConta | null) => Gancho
  fila: { leituras: Leitura[]; toques: Toque[] }
}

const CONTA: MinhaConta = { pessoaId: 'p-ficticia', nome: 'Pb. Fictício', perfis: ['ministro'] }
const QUANDO = '2026-12-09T13:00:00Z'
type Resposta = Parameters<Leitura['responder']>[0]

function aviso(id: string, lido: boolean): Notificacao {
  return { id, tipo: 'recado', titulo: `Aviso ${id}`, texto: 'Texto de mentira.', link: null, urgente: false, quando: QUANDO, lida_em: lido ? QUANDO : null, enviada_por: null }
}

/** O que o banco responde: os avisos da lista (o id e se está lido) e quantos não lidos ficam fora dela (a lista traz os 30 mais novos). */
function banco(avisos: Record<string, boolean>, foraDaLista = 0): Resposta {
  const itens = Object.entries(avisos).map(([id, lido]) => aviso(id, lido))
  return { dados: { itens, nao_lidas: itens.filter((n) => n.lida_em === null).length + foraDaLista }, erro: null }
}

const andar = async () => {
  for (let i = 0; i < 5; i++) await new Promise<void>((pronto) => setImmediate(pronto))
}

describe('o sino: o aviso tocado continua lido quando a leitura chega depois do toque (#142)', () => {
  let m: Modulo
  let sino: Gancho | null = null
  const globais = globalThis as unknown as Record<string, unknown>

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
    globais.window = { setInterval: () => 0, clearInterval: () => {} }
    globais.document = { visibilityState: 'visible', addEventListener: () => {}, removeEventListener: () => {} }
  })
  after(() => {
    delete globais.window
    delete globais.document
  })
  beforeEach(() => {
    m.fila.leituras.splice(0)
    m.fila.toques.splice(0)
  })
  afterEach(() => {
    sino?.desmontar()
    sino = null
  })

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
  /** As leituras que o sino ainda fizer (se fizer) já encontram o banco como está agora. */
  async function responderAsLeiturasQueFaltam(resposta: Resposta) {
    for (let i = 0; i < 10 && m.fila.leituras.length > 0; i++) await responderLeitura(resposta)
    assert.equal(m.fila.leituras.length, 0, 'o sino parou de ler')
  }

  /** Monta o sino com a primeira leitura respondida. */
  async function abrir(avisos: Record<string, boolean>, foraDaLista = 0): Promise<Gancho> {
    sino = m.montarGancho(m.useSino, CONTA)
    await andar()
    await responderLeitura(banco(avisos, foraDaLista))
    assert.equal(sino.atual.carregado, true)
    return sino
  }
  /** Abrir o sino (Layout.tsx) lê os avisos de novo; a leitura fica parada até o teste responder. */
  async function abrirOSino(s: Gancho) {
    s.atual.recarregar()
    await andar()
    assert.equal(m.fila.leituras.length, 1, 'abrir o sino lê de novo')
  }
  function continuaLido(s: Gancho, chave: string, momento: string) {
    assert.ok(s.atual.lidos.has(chave), `${momento}: o aviso ${chave} continua lido`)
    assert.equal(s.atual.naoLidos, 0, `${momento}: a bolinha do sino não volta`)
  }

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
    await responderToque({ dados: 1, erro: null })
    await responderAsLeiturasQueFaltam(banco({ A: true, B: true }))
    continuaLido(s, 'A', 'depois de o toque gravar')
  })

  it('o toque já gravou, e a leitura que saiu antes dele chega depois: o aviso continua lido', async () => {
    const s = await abrir({ A: false, B: true })
    await abrirOSino(s)
    s.atual.marcarLido('A')
    await andar()
    await responderToque({ dados: 1, erro: null })
    await responderLeitura(banco({ A: false, B: true }))
    continuaLido(s, 'A', 'depois da leitura atrasada')
    await responderAsLeiturasQueFaltam(banco({ A: true, B: true }))
    continuaLido(s, 'A', 'no fim')
  })

  it('a leitura que saiu com o toque ainda gravando (o banco a atendeu antes de gravar) também não desmarca', async () => {
    const s = await abrir({ A: false, B: true })
    s.atual.marcarLido('A')
    await andar()
    await abrirOSino(s)
    await responderLeitura(banco({ A: false, B: true }))
    continuaLido(s, 'A', 'depois da leitura atrasada')
    await responderToque({ dados: 1, erro: null })
    await responderAsLeiturasQueFaltam(banco({ A: true, B: true }))
    continuaLido(s, 'A', 'no fim')
  })

  it('"Marcar todos como lidos": a leitura atrasada não traz de volta a bolinha nem a contagem (nem a dos que ficam fora da lista)', async () => {
    const s = await abrir({ A: false, B: false }, 5)
    assert.equal(s.atual.naoLidos, 7)
    await abrirOSino(s)
    s.atual.marcarTodos()
    await andar()
    assert.deepEqual(m.fila.toques.map((t) => t.ids), [null])
    assert.equal(s.atual.naoLidos, 0)
    await responderLeitura(banco({ A: false, B: false }, 5))
    continuaLido(s, 'A', 'depois da leitura atrasada')
    continuaLido(s, 'B', 'depois da leitura atrasada')
    await responderToque({ dados: 7, erro: null })
    await responderAsLeiturasQueFaltam(banco({ A: true, B: true }))
    continuaLido(s, 'A', 'no fim')
  })

  it('a leitura que sai depois do toque gravado vale: o aviso novo chega não lido, e o tocado continua lido', async () => {
    const s = await abrir({ A: false, B: true })
    s.atual.marcarLido('A')
    await andar()
    await responderToque({ dados: 1, erro: null })
    await abrirOSino(s)
    await responderLeitura(banco({ C: false, A: true, B: true }))
    assert.deepEqual(s.atual.itens.map((i) => i.chave), ['C', 'A', 'B'])
    assert.ok(!s.atual.lidos.has('C'), 'o aviso novo chega não lido')
    assert.ok(s.atual.lidos.has('A'))
    assert.equal(s.atual.naoLidos, 1)
    assert.equal(m.fila.leituras.length, 0, 'sem leitura a mais')
  })

  it('o banco não gravou o lido (o toque falhou): a leitura seguinte mostra o aviso como não lido, que é a verdade', async () => {
    const s = await abrir({ A: false, B: true })
    await abrirOSino(s)
    s.atual.marcarLido('A')
    await andar()
    await responderToque({ dados: null, erro: 'Não foi possível concluir. Tente de novo.' })
    await responderLeitura(banco({ A: false, B: true }))
    await responderAsLeiturasQueFaltam(banco({ A: false, B: true }))
    assert.ok(!s.atual.lidos.has('A'))
    assert.equal(s.atual.naoLidos, 1)
  })
})
