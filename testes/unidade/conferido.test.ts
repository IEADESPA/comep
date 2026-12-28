// O "Conferi" das confirmações que gravam de uma vez só: liberar a cobrança automática (a 10.12) e reajustar as
// cobranças em aberto (a 10.13). As duas telas usam o mesmo gancho (src/estado/useConferido.ts): sem o "Conferi", o
// botão fica travado e nada é gravado; com ele, a gravação roda uma vez só, mesmo no clique dobrado (o I6 do portão de
// 10/12/2026). O teste roda o gancho de verdade, montado com o React de mentira só de ganchos (apoio/reactDeMentira.ts).
// Rodar: npm test

import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import type { useConferido } from '../../src/estado/useConferido.ts'
import { montar } from './apoio/montar.ts'
import type { montarGancho } from './apoio/reactDeMentira.ts'

type Modulo = { useConferido: typeof useConferido; montarGancho: typeof montarGancho }

const andar = async () => {
  for (let i = 0; i < 5; i++) await new Promise<void>((pronto) => setImmediate(pronto))
}

/** A gravação de mentira: conta as chamadas e só termina quando o teste manda. */
function gravacao() {
  let terminar: () => void = () => {}
  const g = {
    chamadas: 0,
    acao: () => {
      g.chamadas += 1
      return new Promise<void>((pronto) => {
        terminar = pronto
      })
    },
    terminar: () => terminar(),
  }
  return g
}

describe('o "Conferi" de liberar a cobrança e de reajustar as cobranças (o I6 do portão)', () => {
  let m: Modulo
  before(async () => {
    m = await montar<Modulo>(
      'conferido',
      `export { useConferido } from './src/estado/useConferido'
       export { montarGancho } from 'react'`,
      {},
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
    // o useUmaVez pergunta quem está com o foco (#252); aqui, sem tela, ninguém
    Object.defineProperty(globalThis, 'document', { configurable: true, value: { activeElement: null } })
  })
  after(() => void Reflect.deleteProperty(globalThis, 'document'))

  it('sem o "Conferi", o botão fica travado e confirmar não grava nada', { timeout: 10_000 }, async () => {
    const g = gravacao()
    const c = m.montarGancho(m.useConferido, g.acao)
    assert.equal(c.atual.conferi, false)
    assert.equal(c.atual.podeConfirmar, false)
    // sem esperar: se a guarda faltasse, a gravação de mentira ficaria parada
    void c.atual.confirmar()
    await andar()
    assert.equal(g.chamadas, 0)
    g.terminar()
    c.desmontar()
  })

  it('com o "Conferi", grava uma vez só, mesmo no clique dobrado; enquanto grava, o botão fica travado', { timeout: 10_000 }, async () => {
    const g = gravacao()
    const c = m.montarGancho(m.useConferido, g.acao)
    c.atual.marcar(true)
    await andar()
    assert.equal(c.atual.podeConfirmar, true)
    const primeiro = c.atual.confirmar()
    const segundo = c.atual.confirmar()
    await andar()
    if (g.chamadas !== 1) g.terminar()
    assert.equal(g.chamadas, 1)
    assert.equal(c.atual.enviando, true)
    assert.equal(c.atual.podeConfirmar, false)
    g.terminar()
    await Promise.all([primeiro, segundo])
    await andar()
    assert.equal(c.atual.enviando, false)
    assert.equal(c.atual.podeConfirmar, true)
    assert.equal(g.chamadas, 1)
    c.desmontar()
  })

  it('desmarcar o "Conferi" trava o botão de novo', { timeout: 10_000 }, async () => {
    const g = gravacao()
    const c = m.montarGancho(m.useConferido, g.acao)
    c.atual.marcar(true)
    await andar()
    c.atual.marcar(false)
    await andar()
    assert.equal(c.atual.podeConfirmar, false)
    void c.atual.confirmar()
    await andar()
    assert.equal(g.chamadas, 0)
    g.terminar()
    c.desmontar()
  })
})
