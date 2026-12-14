// O Meu pedido que espera a resposta (src/estado/useRespostaDoPedido.ts; issue #154, 14/12/2026): a tela "Pedido
// enviado!" diz "Pode guardar o celular. A resposta aparece aqui e no sino", e antes só mudava fechando e abrindo de novo.
// Agora, enquanto o pedido espera (enviado, ou mandado para a AGO), a tela confere a situação quando volta a ficar à vista
// (o celular desbloqueado, a aba de volta) e a cada 30 segundos com ela à vista; mudou, carrega a tela de novo. O teste
// roda o gancho de verdade, montado com o React de mentira só de ganchos (apoio/reactDeMentira.ts), com o relógio e a
// aba de mentira, e as conferências paradas numa fila até o teste responder. Os casos contam as conferências, porque
// cada uma vai ao banco: nenhuma com a tela escondida nem com o pedido já respondido. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import type { Resultado } from '../../src/dados/cliente.ts'
import type { useRespostaDoPedido } from '../../src/estado/useRespostaDoPedido.ts'
import { montar } from './apoio/montar.ts'
import type { montarGancho } from './apoio/reactDeMentira.ts'

type Modulo = { useRespostaDoPedido: typeof useRespostaDoPedido; SEGUNDOS_PARA_CONFERIR: number; montarGancho: typeof montarGancho }
type Resposta = Resultado<{ situacao: string } | null>
type Conferencia = { responder: (r: Resposta) => void; falhar: (e: Error) => void }

const andar = async () => {
  for (let i = 0; i < 5; i++) await new Promise<void>((pronto) => setImmediate(pronto))
}

describe('o Meu pedido esperando a resposta confere sozinho e carrega de novo quando ela chega (#154)', () => {
  let m: Modulo
  const globais = globalThis as unknown as Record<string, unknown>
  /** os relógios ligados (setInterval) e os ouvintes da aba (visibilitychange) */
  const relogios = new Map<number, { funcao: () => void; ms: number }>()
  const ouvintes = new Set<() => void>()
  let proximoRelogio = 1
  const aba = { visibilityState: 'visible' }
  /** as conferências que foram ao banco e esperam a resposta */
  const conferencias: Conferencia[] = []
  let recargas = 0
  let gancho: { desmontar: () => void } | null = null

  before(async () => {
    m = await montar<Modulo>(
      'respostaDoPedido',
      `export { useRespostaDoPedido, SEGUNDOS_PARA_CONFERIR } from './src/estado/useRespostaDoPedido'
       export { montarGancho } from 'react'`,
      {},
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
    globais.window = {
      setInterval: (funcao: () => void, ms: number) => {
        relogios.set(proximoRelogio, { funcao, ms })
        return proximoRelogio++
      },
      clearInterval: (id: number) => {
        relogios.delete(id)
      },
    }
    globais.document = {
      get visibilityState() {
        return aba.visibilityState
      },
      addEventListener: (evento: string, funcao: () => void) => {
        if (evento === 'visibilitychange') ouvintes.add(funcao)
      },
      removeEventListener: (evento: string, funcao: () => void) => {
        if (evento === 'visibilitychange') ouvintes.delete(funcao)
      },
    }
  })
  after(() => {
    delete globais.window
    delete globais.document
  })
  beforeEach(() => {
    relogios.clear()
    ouvintes.clear()
    conferencias.splice(0)
    recargas = 0
    aba.visibilityState = 'visible'
  })
  afterEach(() => {
    gancho?.desmontar()
    gancho = null
  })

  /** A conferência vai ao banco e fica parada até o teste responder. */
  const buscarPedido = () =>
    new Promise<Resposta>((responder, falhar) => {
      conferencias.push({ responder, falhar })
    })
  const recarregar = () => {
    recargas += 1
  }

  async function abrir(situacao: string | undefined) {
    gancho = m.montarGancho(m.useRespostaDoPedido, situacao, buscarPedido, recarregar)
    await andar()
  }
  async function passarOTempo() {
    assert.equal(relogios.size, 1, 'um relógio ligado')
    for (const { funcao } of relogios.values()) funcao()
    await andar()
  }
  async function voltarATela() {
    aba.visibilityState = 'visible'
    for (const funcao of ouvintes) funcao()
    await andar()
  }
  async function esconderATela() {
    aba.visibilityState = 'hidden'
    for (const funcao of ouvintes) funcao()
    await andar()
  }
  async function responder(r: Resposta) {
    const conferencia = conferencias.shift()
    assert.ok(conferencia, 'havia uma conferência esperando a resposta')
    conferencia.responder(r)
    await andar()
  }
  const situacao = (s: string): Resposta => ({ dados: { situacao: s }, erro: null })

  it('enviado: a cada 30 segundos com a tela à vista confere; enquanto nada muda, não carrega de novo; aprovado, carrega', async () => {
    await abrir('enviado')
    assert.equal(conferencias.length, 0, 'ao abrir, a tela já carregou: não confere de novo')
    assert.equal([...relogios.values()][0].ms, m.SEGUNDOS_PARA_CONFERIR * 1000)
    assert.equal(m.SEGUNDOS_PARA_CONFERIR, 30)
    await passarOTempo()
    assert.equal(conferencias.length, 1)
    await responder(situacao('enviado'))
    assert.equal(recargas, 0, 'a mesma situação: a tela fica como está')
    await passarOTempo()
    await responder(situacao('aprovado'))
    assert.equal(recargas, 1, 'a resposta chegou: a tela carrega de novo')
  })

  it('o celular guardado não confere; ao voltar à tela, confere na hora', async () => {
    await abrir('enviado')
    await esconderATela()
    await passarOTempo()
    assert.equal(conferencias.length, 0, 'com a tela escondida, nada vai ao banco')
    await voltarATela()
    assert.equal(conferencias.length, 1, 'de volta à tela, confere')
    await responder(situacao('pendencia'))
    assert.equal(recargas, 1)
  })

  it('mandado para a AGO também espera a resposta', async () => {
    await abrir('aguardando_assembleia')
    await voltarATela()
    await responder(situacao('recusado'))
    assert.equal(recargas, 1)
  })

  it('o pedido que não espera resposta (com pendência, aprovado, recusado, desistiu, sem pedido) não confere', async () => {
    for (const s of ['pendencia', 'aprovado', 'recusado', 'desistiu', undefined]) {
      await abrir(s)
      assert.equal(relogios.size, 0, `${s}: sem relógio`)
      assert.equal(ouvintes.size, 0, `${s}: sem ouvir a aba`)
      gancho?.desmontar()
      gancho = null
    }
  })

  it('a conferência que falha (sem internet ao desbloquear) não carrega de novo nem quebra; a próxima tenta de novo', async () => {
    await abrir('enviado')
    await voltarATela()
    await responder({ dados: null, erro: 'Não foi possível concluir agora.' })
    await passarOTempo()
    const conferencia = conferencias.shift()
    assert.ok(conferencia)
    conferencia.falhar(new Error('Failed to fetch'))
    await andar()
    assert.equal(recargas, 0)
    await passarOTempo()
    await responder(situacao('aprovado'))
    assert.equal(recargas, 1)
  })

  it('ao sair da tela, desliga o relógio e a aba; a resposta que chega depois não carrega nada', async () => {
    await abrir('enviado')
    await passarOTempo()
    gancho?.desmontar()
    gancho = null
    assert.equal(relogios.size, 0)
    assert.equal(ouvintes.size, 0)
    await responder(situacao('aprovado'))
    assert.equal(recargas, 0)
  })
})
